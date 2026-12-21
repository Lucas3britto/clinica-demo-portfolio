package br.com.sistemaintegrado;

import com.fasterxml.jackson.databind.ObjectMapper;
import br.com.sistemaintegrado.PatientWorkspaceController.PaymentMethod;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import org.springframework.http.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/personalized-sales")
class PersonalizedSaleController {
    private final JdbcClient db;
    private final ObjectMapper json;

    PersonalizedSaleController(JdbcClient db, ObjectMapper json) {
        this.db = db;
        this.json = json;
    }

    record Line(@Positive Long procedureId, @NotBlank @Size(max = 160) String label,
                @Min(1) @Max(999) int quantity,
                @NotNull @DecimalMin("0.01") @Digits(integer = 8, fraction = 2) BigDecimal unitPrice,
                @NotNull @DecimalMin("0") @Digits(integer = 8, fraction = 2) BigDecimal unitDiscount) {}
    record Sale(@Positive long patientId, @Positive long sellerId,
                @NotBlank @Size(max = 80) String category, @NotNull @PastOrPresent LocalDate saleDate,
                @NotBlank @Size(max = 160) String title,
                @NotNull @DecimalMin("0") @Digits(integer = 10, fraction = 2) BigDecimal discount,
                boolean paid, PaymentMethod paymentMethod,
                @NotNull @Size(min = 1, max = 30) List<@NotNull @Valid Line> items) {}

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional(rollbackFor = IOException.class)
    public Map<String, Object> save(@Valid @RequestBody Sale sale) throws IOException {
        if (!sale.paid() && sale.paymentMethod() != null) {
            throw invalid("Informe a forma de pagamento apenas para vendas recebidas.");
        }
        requireActive("patients", sale.patientId());
        requireActive("professionals", sale.sellerId());
        BigDecimal total = BigDecimal.ZERO;
        for (Line line : sale.items()) {
            if (line.procedureId() != null) requireActive("procedures", line.procedureId());
            if (line.unitDiscount().compareTo(line.unitPrice()) > 0) throw invalid("O desconto unitário excede o valor do item.");
            total = total.add(line.unitPrice().subtract(line.unitDiscount()).multiply(BigDecimal.valueOf(line.quantity())));
        }
        total = total.subtract(sale.discount());
        if (total.signum() <= 0 || total.precision() - total.scale() > 10) throw invalid("Confira o valor total da venda.");
        long chargeId = db.sql("""
            INSERT INTO patient_charges(patient_id, title, amount, paid_at, payment_method)
            VALUES (:patient, :title, :amount, CASE WHEN :paid THEN now() ELSE NULL END, :method) RETURNING id
            """).param("patient", sale.patientId()).param("title", sale.title().strip())
            .param("amount", total).param("paid", sale.paid())
            .param("method", sale.paymentMethod() == null ? null : sale.paymentMethod().name())
            .query(Long.class).single();
        long saleId = db.sql("""
            INSERT INTO personalized_sales(charge_id, seller_id, category, sale_date, items, discount)
            VALUES (:charge, :seller, :category, :date, CAST(:items AS jsonb), :discount) RETURNING id
            """).param("charge", chargeId).param("seller", sale.sellerId()).param("category", sale.category().strip())
            .param("date", sale.saleDate()).param("items", json.writeValueAsString(sale.items()))
            .param("discount", sale.discount()).query(Long.class).single();
        return Map.of("id", saleId, "chargeId", chargeId, "amount", total);
    }

    private void requireActive(String table, long id) {
        if (db.sql("SELECT id FROM " + table + " WHERE id = ? AND archived_at IS NULL FOR SHARE")
            .param(id).query(Long.class).optional().isEmpty()) throw invalid("Selecione cadastros ativos.");
    }

    private static ResponseStatusException invalid(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> rejected(ResponseStatusException failure) {
        return ResponseEntity.status(failure.getStatusCode()).body(Map.of("message", failure.getReason()));
    }
}
