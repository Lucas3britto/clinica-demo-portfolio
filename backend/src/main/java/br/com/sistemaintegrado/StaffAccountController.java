package br.com.sistemaintegrado;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/admin/staff-accounts")
class StaffAccountController {
    private final JdbcClient db;
    private final PasswordEncoder encoder;

    StaffAccountController(JdbcClient db, PasswordEncoder encoder) {
        this.db = db;
        this.encoder = encoder;
    }

    enum Role { ADMIN, ESTHETICIAN }

    record Account(@NotBlank @Size(max = 120) String username,
                   String password,
                   @NotNull Role role) {}

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    void create(@Valid @RequestBody Account account) {
        String login = normalize(account.username());
        validatePassword(account.password());
        int inserted = db.sql("""
            INSERT INTO staff_users(username, password_hash, is_admin)
            VALUES (?, ?, ?) ON CONFLICT (username) DO NOTHING
            """).params(login, encoder.encode(account.password()), account.role() == Role.ADMIN).update();
        if (inserted == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Esse nome de usuário já está em uso.");
        }
    }

    record AccountSummary(String username, Role role) {}
    record AccountEdit(@NotBlank @Size(max = 120) String username, String password) {}

    @GetMapping
    List<AccountSummary> list() {
        return db.sql("SELECT username, is_admin FROM staff_users ORDER BY username")
            .query((row, index) -> new AccountSummary(row.getString("username"),
                row.getBoolean("is_admin") ? Role.ADMIN : Role.ESTHETICIAN)).list();
    }

    @PatchMapping("/{username}")
    AccountSummary edit(@PathVariable String username, @Valid @RequestBody AccountEdit account) {
        String login = normalize(account.username());
        String hash = null;
        if (account.password() != null && !account.password().isEmpty()) {
            validatePassword(account.password());
            hash = encoder.encode(account.password());
        }
        try {
            return db.sql("""
                UPDATE staff_users SET username = ?, password_hash = COALESCE(?, password_hash)
                WHERE username = ? RETURNING is_admin
                """).params(login, hash, username)
                .query((row, index) -> new AccountSummary(login,
                    row.getBoolean("is_admin") ? Role.ADMIN : Role.ESTHETICIAN)).optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Conta indisponível."));
        } catch (DuplicateKeyException failure) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Esse nome de usuário já está em uso.");
        }
    }

    private static String normalize(String username) {
        String login = username.strip().toLowerCase(Locale.ROOT);
        if (!login.matches("[a-z0-9][a-z0-9_.@+-]{2,119}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe um usuário válido.");
        }
        return login;
    }

    private static void validatePassword(String password) {
        if (password == null || password.isBlank() || password.length() < 12) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A senha precisa ter pelo menos 12 caracteres.");
        }
        if (password.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A senha pode ter até 72 bytes.");
        }
    }
    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> rejected(ResponseStatusException failure) {
        return ResponseEntity.status(failure.getStatusCode()).body(Map.of("message", failure.getReason()));
    }
}
