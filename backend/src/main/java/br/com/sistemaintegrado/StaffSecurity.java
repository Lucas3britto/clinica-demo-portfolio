package br.com.sistemaintegrado;

import jakarta.servlet.DispatcherType;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@Configuration
class StaffSecurity {
    @Bean
    SecurityFilterChain security(HttpSecurity http) throws Exception {
        return http
            .authorizeHttpRequests(rules -> rules
                .dispatcherTypeMatchers(DispatcherType.ERROR, DispatcherType.FORWARD).permitAll()
                .requestMatchers(HttpMethod.GET, "/", "/index.html", "/assets/**", "/scales/**").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/auth/session", "/api/public/intake/*").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/auth/login", "/api/public/intake/*").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/patients", "/api/catalog/*", "/api/appointments", "/api/appointment-packages", "/api/agenda-blocks")
                    .hasAnyRole("ADMIN", "ESTHETICIAN")
                .requestMatchers(HttpMethod.POST, "/api/patients", "/api/appointments", "/api/personalized-sales", "/api/intake-links")
                    .hasAnyRole("ADMIN", "ESTHETICIAN")
                .anyRequest().hasRole("ADMIN"))
            .csrf(csrf -> csrf.ignoringRequestMatchers(request ->
                "POST".equals(request.getMethod()) &&
                request.getServletPath().matches("/api/public/intake/[A-Za-z0-9_-]{43}")))
            .exceptionHandling(errors -> errors.authenticationEntryPoint((request, response, failure) ->
                response.setStatus(401)))
            .formLogin(form -> form.loginProcessingUrl("/api/auth/login")
                .successHandler((request, response, authentication) -> response.setStatus(204))
                .failureHandler((request, response, failure) -> response.setStatus(401)))
            .logout(logout -> logout.logoutUrl("/api/auth/logout").deleteCookies("JSESSIONID")
                .logoutSuccessHandler((request, response, authentication) -> response.setStatus(204)))
            .requestCache(cache -> cache.disable())
            .build();
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);
    }

    @Bean
    UserDetailsService staffUsers(JdbcClient db, PasswordEncoder encoder,
        @Value("${clinic.local-demo-login:false}") boolean demoLogin,
        @Value("${server.address:}") String serverAddress,
        @Value("${server.servlet.session.cookie.secure:false}") boolean secureCookie) {
        boolean loopback = serverAddress.equals("127.0.0.1") || serverAddress.equals("::1");
        String localAdminHash = demoLogin && loopback && !secureCookie ? encoder.encode("admin") : null;
        String localEstheticianHash = localAdminHash == null ? null : encoder.encode("esteticista");
        return username -> db.sql("SELECT username, password_hash, enabled, is_admin FROM staff_users WHERE username = ?")
            .param(username.strip().toLowerCase(Locale.ROOT))
            .query((row, index) -> User.withUsername(row.getString("username"))
                .password(row.getString("password_hash")).roles(row.getBoolean("is_admin") ? new String[]{"ADMIN", "STAFF"} : new String[]{"ESTHETICIAN", "STAFF"})
                .disabled(!row.getBoolean("enabled")).build())
            .optional().orElseGet(() -> {
                if (localAdminHash != null && username.strip().equalsIgnoreCase("admin")) {
                    return User.withUsername("admin").password(localAdminHash).roles("ADMIN", "STAFF").build();
                }
                if (localEstheticianHash != null && username.strip().equalsIgnoreCase("esteticista")) {
                    return User.withUsername("esteticista").password(localEstheticianHash).roles("ESTHETICIAN", "STAFF").build();
                }
                throw new UsernameNotFoundException("Usuário inválido.");
            });
    }

    @Bean
    ApplicationRunner provisionStaff(JdbcClient db, PasswordEncoder encoder,
        @Value("${STAFF_BOOTSTRAP_USER:}") String username,
        @Value("${STAFF_BOOTSTRAP_PASSWORD:}") String password,
        @Value("${STAFF_ESTHETICIAN_USER:}") String estheticianUsername,
        @Value("${STAFF_ESTHETICIAN_PASSWORD:}") String estheticianPassword) {
        return arguments -> {
            createStaffIfMissing(db, encoder, username, password, true);
            createStaffIfMissing(db, encoder, estheticianUsername, estheticianPassword, false);
        };
    }

    private static void createStaffIfMissing(JdbcClient db, PasswordEncoder encoder, String username, String password, boolean admin) {
        if (username.isBlank() && password.isEmpty()) return;
        String login = username.strip().toLowerCase(Locale.ROOT);
        if (!login.matches("[a-z0-9][a-z0-9_.@+-]{2,119}") || password.length() < 12 ||
            password.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new IllegalArgumentException("Configure um usuário válido e uma senha de 12 a 72 bytes.");
        }
        if (db.sql("SELECT 1 FROM staff_users WHERE username = ?").param(login).query(Integer.class).optional().isPresent()) return;
        db.sql("INSERT INTO staff_users(username, password_hash, is_admin) VALUES (?, ?, ?) ON CONFLICT DO NOTHING")
            .params(login, encoder.encode(password), admin).update();
    }
}

@RestController
class StaffSessionController {
    @GetMapping("/api/auth/session")
    Map<String, Object> session(Authentication user, CsrfToken csrf) {
        boolean authenticated = user != null && user.isAuthenticated() && !(user instanceof AnonymousAuthenticationToken);
        boolean admin = authenticated && user.getAuthorities().stream().anyMatch(role -> role.getAuthority().equals("ROLE_ADMIN"));
        return Map.of("authenticated", authenticated, "username", authenticated ? user.getName() : "", "admin", admin,
            "csrfToken", csrf.getToken(), "csrfHeader", csrf.getHeaderName());
    }
}
