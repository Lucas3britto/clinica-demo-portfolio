package br.com.sistemaintegrado;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/finance")
class MonthlyFinanceController {
    private static final ZoneId CLINIC_ZONE = ZoneId.of("America/Sao_Paulo");
    private final JdbcClient db;

    MonthlyFinanceController(JdbcClient db) {
        this.db = db;
    }

    record PaymentTotal(String method, BigDecimal amount) {}
    record MonthlyReport(String month, BigDecimal paid, BigDecimal outstanding, BigDecimal openQuotes,
                         BigDecimal saleDiscounts, List<PaymentTotal> paymentMethods) {}
    private record MonthlyRow(BigDecimal paid, BigDecimal outstanding, BigDecimal openQuotes,
                              BigDecimal saleDiscounts, String method, BigDecimal methodAmount) {}

    @GetMapping("/monthly")
    MonthlyReport monthly(@RequestParam String month) {
        YearMonth reference = parseMonth(month);
        LocalDate first = reference.atDay(1);
        LocalDate next = reference.plusMonths(1).atDay(1);
        var rows = db.sql("""
            WITH payment_methods AS (
                SELECT COALESCE(payment_method, 'UNSPECIFIED') AS method, SUM(amount) AS amount
                FROM patient_charges
                WHERE amount > 0 AND paid_at >= :startInstant AND paid_at < :endInstant
                GROUP BY COALESCE(payment_method, 'UNSPECIFIED')
            ), month_sales AS (
                SELECT discount, items
                FROM personalized_sales
                WHERE sale_date >= :startDate AND sale_date < :endDate
            ), totals AS (
                SELECT
                    COALESCE((SELECT SUM(amount) FROM payment_methods), 0) AS paid,
                    COALESCE((SELECT SUM(amount) FROM patient_charges
                        WHERE created_at < :endInstant AND (paid_at IS NULL OR paid_at >= :endInstant)), 0)
                        AS outstanding,
                    COALESCE((SELECT SUM(amount) FROM patient_quotes
                        WHERE created_at < :endInstant AND (status = 'OPEN' OR resolved_at >= :endInstant)), 0)
                        AS open_quotes,
                    COALESCE((SELECT SUM(discount) FROM month_sales), 0)
                        + COALESCE((SELECT SUM((item ->> 'quantity')::numeric * (item ->> 'unitDiscount')::numeric)
                            FROM month_sales CROSS JOIN LATERAL jsonb_array_elements(items) AS lines(item)), 0)
                        + COALESCE((SELECT SUM(discount_amount) FROM patient_procedure_packages
                            WHERE created_at >= :startInstant AND created_at < :endInstant), 0)
                        AS sale_discounts
            )
            SELECT totals.*, methods.method, methods.amount AS method_amount
            FROM totals LEFT JOIN payment_methods methods ON TRUE
            ORDER BY method_amount DESC NULLS LAST, methods.method
            """)
            .param("startInstant", first.atStartOfDay(CLINIC_ZONE).toOffsetDateTime())
            .param("endInstant", next.atStartOfDay(CLINIC_ZONE).toOffsetDateTime())
            .param("startDate", first)
            .param("endDate", next)
            .query((row, index) -> new MonthlyRow(row.getBigDecimal("paid"), row.getBigDecimal("outstanding"),
                row.getBigDecimal("open_quotes"), row.getBigDecimal("sale_discounts"), row.getString("method"),
                row.getBigDecimal("method_amount"))).list();
        var totals = rows.getFirst();
        var payments = rows.stream().filter(row -> row.method() != null)
            .map(row -> new PaymentTotal(row.method(), row.methodAmount())).toList();
        return new MonthlyReport(month, totals.paid(), totals.outstanding(), totals.openQuotes(),
            totals.saleDiscounts(), payments);
    }

    private static YearMonth parseMonth(String month) {
        if (month.matches("[0-9]{4}-[0-9]{2}") && !month.startsWith("0000")) {
            try {
                return YearMonth.parse(month);
            } catch (DateTimeParseException invalidMonth) {
                // Return the same validation message as a malformed year or month.
            }
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe o mês no formato AAAA-MM.");
    }
}
