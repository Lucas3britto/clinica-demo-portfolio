package br.com.sistemaintegrado;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/** Blocks input collection on the server, including direct API requests. */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
class PortfolioReadOnlyFilter extends OncePerRequestFilter {
    private static final Set<String> SAFE_METHODS = Set.of("GET", "HEAD", "OPTIONS");
    private static final Set<String> AUTH_PATHS = Set.of("/api/auth/login", "/api/auth/logout");
    private final boolean readOnly;

    PortfolioReadOnlyFilter(@Value("${clinic.portfolio.read-only:true}") boolean readOnly) {
        this.readOnly = readOnly;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                   FilterChain chain) throws ServletException, IOException {
        String path = request.getServletPath();
        boolean auth = "POST".equals(request.getMethod()) && AUTH_PATHS.contains(path);
        boolean intake = path.startsWith("/api/public/intake") || path.startsWith("/api/intake-links");
        if (readOnly && path.startsWith("/api/") && (intake || (!SAFE_METHODS.contains(request.getMethod()) && !auth))) {
            response.setStatus(403);
            response.setContentType("application/json;charset=UTF-8");
            response.getWriter().write("{\"message\":\"Demonstração somente leitura. Cadastros, convites e uploads estão desativados.\"}");
            return;
        }
        chain.doFilter(request, response);
    }
}
