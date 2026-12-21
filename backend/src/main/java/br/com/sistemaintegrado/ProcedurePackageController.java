package br.com.sistemaintegrado;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Positive;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
class ProcedurePackageController {
    private final JdbcClient db;

    ProcedurePackageController(JdbcClient db) {
        this.db = db;
    }

    private static final BigDecimal MAX_CHARGE = new BigDecimal("9999999999.99");
    private static final BigDecimal ONE_HUNDRED = new BigDecimal("100");

    enum DiscountType { AMOUNT, PERCENT }

    record PackageInput(@Positive long procedureId, @NotNull @Min(1) @Max(999) Integer totalSessions,
                        DiscountType discountType,
                        @DecimalMin("0") @Digits(integer = 13, fraction = 2) BigDecimal discountValue) {}

    @GetMapping("/patients/{patientId}/packages")
    List<Map<String, Object>> list(@PathVariable long patientId) {
        return db.sql("""
            SELECT pp.id, pp.procedure_id, s.name AS procedure_name, pp.total_sessions,
                   pp.remaining_sessions, GREATEST(pp.remaining_sessions - booked.count, 0) AS available_sessions,
                   pp.created_at, pp.charge_id, pp.unit_price, pp.gross_amount,
                   pp.discount_type, pp.discount_value, pp.discount_amount, pp.net_amount
            FROM patient_procedure_packages pp
            JOIN patients p ON p.id = pp.patient_id AND p.archived_at IS NULL
            JOIN procedures s ON s.id = pp.procedure_id
            CROSS JOIN LATERAL (
                SELECT count(*) FROM appointments a
                WHERE a.package_id = pp.id AND a.status IN ('SCHEDULED', 'CONFIRMED', 'ARRIVED')
            ) booked
            WHERE pp.patient_id = ?
            ORDER BY pp.created_at DESC, pp.id DESC
            """).param(patientId).query().listOfRows();
    }

    @PostMapping("/patients/{patientId}/packages")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String, Object> create(@PathVariable long patientId, @Valid @RequestBody PackageInput input) {
        if (db.sql("SELECT id FROM patients WHERE id = ? AND archived_at IS NULL FOR SHARE")
            .param(patientId).query(Long.class).optional().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Paciente indisponível.");
        }
        var procedure = db.sql("SELECT name, price FROM procedures WHERE id = ? AND archived_at IS NULL FOR SHARE")
            .param(input.procedureId()).query().listOfRows().stream().findFirst()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selecione um procedimento ativo."));
        BigDecimal price = (BigDecimal) procedure.get("price");
        if (price == null) throw invalid("Cadastre o valor do procedimento antes de criar um pacote.");
        int total = input.totalSessions();
        BigDecimal gross = price.multiply(BigDecimal.valueOf(total));
        DiscountType type = input.discountType() == null ? DiscountType.AMOUNT : input.discountType();
        BigDecimal value = input.discountValue() == null ? BigDecimal.ZERO : input.discountValue();
        if (type == DiscountType.PERCENT && value.compareTo(ONE_HUNDRED) > 0) {
            throw invalid("O desconto percentual deve ser de até 100%.");
        }
        BigDecimal discount = type == DiscountType.PERCENT
            ? gross.multiply(value).movePointLeft(2).setScale(2, RoundingMode.HALF_UP)
            : value;
        if (discount.compareTo(gross) > 0) throw invalid("O desconto não pode superar o valor bruto.");
        BigDecimal net = gross.subtract(discount);
        if (net.compareTo(MAX_CHARGE) > 0) throw invalid("O total excede o limite de cobrança.");
        String procedureName = (String) procedure.get("name");
        long chargeId = db.sql("""
            INSERT INTO patient_charges(patient_id, procedure_id, title, amount, package_charge, paid_at)
            VALUES (?, ?, left(?, 160), ?, true, CASE WHEN ? THEN now() END)
            RETURNING id
            """).params(patientId, input.procedureId(), "Pacote: " + procedureName, net, net.signum() == 0)
            .query(Long.class).single();
        return db.sql("""
            INSERT INTO patient_procedure_packages(patient_id, procedure_id, total_sessions, remaining_sessions,
                charge_id, unit_price, gross_amount, discount_type, discount_value, discount_amount, net_amount)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            RETURNING id, procedure_id, ? AS procedure_name, total_sessions, remaining_sessions,
                      remaining_sessions AS available_sessions, created_at, charge_id, unit_price, gross_amount,
                      discount_type, discount_value, discount_amount, net_amount
            """).params(patientId, input.procedureId(), total, total, chargeId, price, gross, type.name(),
                         value, discount, net, procedureName).query().singleRow();
    }

    @GetMapping("/appointment-packages")
    List<Map<String, Object>> eligible(@RequestParam long patientId, @RequestParam(required = false) Long procedureId) {
        return db.sql("""
            SELECT pp.id, pp.procedure_id, pp.remaining_sessions, pp.remaining_sessions - booked.count AS available_sessions
            FROM patient_procedure_packages pp
            JOIN patients p ON p.id = pp.patient_id AND p.archived_at IS NULL
            JOIN procedures s ON s.id = pp.procedure_id AND s.archived_at IS NULL
            CROSS JOIN LATERAL (
                SELECT count(*) FROM appointments a
                WHERE a.package_id = pp.id AND a.status IN ('SCHEDULED', 'CONFIRMED', 'ARRIVED')
            ) booked
            WHERE pp.patient_id = ? AND pp.procedure_id = COALESCE(?, pp.procedure_id) AND pp.remaining_sessions > booked.count
            ORDER BY pp.created_at, pp.id
            """).param(1, patientId).param(2, procedureId, java.sql.Types.BIGINT).query().listOfRows();
    }

    private static ResponseStatusException invalid(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> rejected(ResponseStatusException failure) {
        return ResponseEntity.status(failure.getStatusCode()).body(Map.of("message", failure.getReason()));
    }
}
