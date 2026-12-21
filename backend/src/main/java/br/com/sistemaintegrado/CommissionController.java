package br.com.sistemaintegrado;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/finance/commissions")
class CommissionController {
    private static final ZoneId CLINIC_ZONE = ZoneId.of("America/Sao_Paulo");
    private final JdbcClient db;

    CommissionController(JdbcClient db) {
        this.db = db;
    }

    record CommissionInput(@NotBlank @Size(max = 120) String username,
                           @NotNull LocalDate saleDate,
                           @NotBlank @Size(max = 160) String description,
                           @NotNull @DecimalMin("0.01") @Digits(integer = 10, fraction = 2) BigDecimal amount,
                           @NotNull @DecimalMin("0") @DecimalMax("100") @Digits(integer = 3, fraction = 2) BigDecimal rate) {}

    record CommissionSale(long id, String username, LocalDate saleDate, String description,
                          BigDecimal amount, BigDecimal rate, BigDecimal commission) {}
    record CommissionReport(List<String> staff, List<CommissionSale> sales) {}

    @GetMapping
    CommissionReport list(@RequestParam String month) {
        YearMonth reference = parseMonth(month);
        var staff = db.sql("SELECT username FROM staff_users WHERE enabled AND NOT is_admin ORDER BY username")
            .query(String.class).list();
        var sales = db.sql("""
            SELECT id, username, sale_date, description, amount, rate, commission
            FROM staff_commission_sales
            WHERE sale_date >= :start AND sale_date < :end
            ORDER BY sale_date DESC, id DESC
            """).param("start", reference.atDay(1)).param("end", reference.plusMonths(1).atDay(1))
            .query(CommissionController::saleRow).list();
        return new CommissionReport(staff, sales);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public CommissionSale create(@Valid @RequestBody CommissionInput input) {
        if (input.saleDate().getYear() < 1 || input.saleDate().isAfter(LocalDate.now(CLINIC_ZONE))) {
            throw invalid("Informe uma data de venda válida que não esteja no futuro.");
        }
        String username = input.username().strip().toLowerCase(Locale.ROOT);
        if (db.sql("SELECT username FROM staff_users WHERE username = ? AND enabled AND NOT is_admin FOR SHARE")
            .param(username).query(String.class).optional().isEmpty()) {
            throw invalid("Selecione uma esteticista ativa.");
        }
        BigDecimal commission = input.amount().multiply(input.rate()).movePointLeft(2)
            .setScale(2, RoundingMode.HALF_UP);
        return db.sql("""
            INSERT INTO staff_commission_sales(username, sale_date, description, amount, rate, commission)
            VALUES (:user, :date, :description, :amount, :rate, :commission)
            RETURNING id, username, sale_date, description, amount, rate, commission
            """).param("user", username).param("date", input.saleDate()).param("description", input.description().strip())
            .param("amount", input.amount()).param("rate", input.rate()).param("commission", commission)
            .query(CommissionController::saleRow).single();
    }

    private static CommissionSale saleRow(ResultSet row, int index) throws SQLException {
        return new CommissionSale(row.getLong("id"), row.getString("username"),
            row.getObject("sale_date", LocalDate.class), row.getString("description"), row.getBigDecimal("amount"),
            row.getBigDecimal("rate"), row.getBigDecimal("commission"));
    }

    private static YearMonth parseMonth(String month) {
        if (month.matches("[0-9]{4}-[0-9]{2}") && !month.startsWith("0000")) {
            try {
                return YearMonth.parse(month);
            } catch (DateTimeParseException ignored) {
                // Apply the same validation message to invalid month numbers.
            }
        }
        throw invalid("Informe o mês no formato AAAA-MM.");
    }

    private static ResponseStatusException invalid(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> rejected(ResponseStatusException failure) {
        return ResponseEntity.status(failure.getStatusCode()).body(Map.of("message", failure.getReason()));
    }
}
