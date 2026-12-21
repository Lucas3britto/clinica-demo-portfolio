package br.com.sistemaintegrado;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/finance/pricing")
class ProcedurePricingController {
    private final JdbcClient db;
    private final ObjectMapper mapper;

    ProcedurePricingController(JdbcClient db, ObjectMapper mapper) {
        this.db = db;
        this.mapper = mapper;
    }

    enum Category { MATERIAL, CONSUMABLE, LABOR, EQUIPMENT, ROOM, OVERHEAD, OTHER }

    record Cost(@NotNull Category category, @NotBlank @Size(max = 120) String name,
                @NotNull @DecimalMin(value = "0", inclusive = false) @Digits(integer = 7, fraction = 4) BigDecimal quantity,
                @NotNull @DecimalMin("0") @Digits(integer = 8, fraction = 4) BigDecimal unitCost) {}
    record Pricing(@NotNull @Size(max = 50) List<@NotNull @Valid Cost> costs,
                   @NotNull @DecimalMin("0") @Digits(integer = 2, fraction = 2) BigDecimal fees,
                   @NotNull @DecimalMin("0") @Digits(integer = 2, fraction = 2) BigDecimal margin) {}

    @GetMapping("/{procedureId}")
    Pricing get(@PathVariable long procedureId) throws JsonProcessingException {
        var saved = db.sql("""
            SELECT CAST(pp.costs AS text) AS costs, pp.fees, pp.margin
            FROM procedures p LEFT JOIN procedure_pricing pp ON pp.procedure_id = p.id
            WHERE p.id = ? AND p.archived_at IS NULL
            """).param(procedureId).query((row, index) -> new Object[]{
                row.getString("costs"), row.getBigDecimal("fees"), row.getBigDecimal("margin")
            }).optional().orElseThrow(ProcedurePricingController::missing);
        if (saved[0] == null) return new Pricing(List.of(), BigDecimal.ZERO, BigDecimal.ZERO);
        return new Pricing(mapper.readerForListOf(Cost.class).readValue((String) saved[0]),
            (BigDecimal) saved[1], (BigDecimal) saved[2]);
    }

    @PutMapping("/{procedureId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void save(@PathVariable long procedureId, @Valid @RequestBody Pricing pricing) throws JsonProcessingException {
        if (pricing.fees().add(pricing.margin()).compareTo(BigDecimal.valueOf(100)) >= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Taxas e margem devem somar menos de 100%.");
        }
        int changed = db.sql("""
            INSERT INTO procedure_pricing(procedure_id, costs, fees, margin)
            SELECT id, CAST(? AS jsonb), ?, ? FROM procedures WHERE id = ? AND archived_at IS NULL FOR SHARE
            ON CONFLICT (procedure_id) DO UPDATE SET costs = EXCLUDED.costs, fees = EXCLUDED.fees, margin = EXCLUDED.margin
            """).params(mapper.writeValueAsString(pricing.costs()), pricing.fees(), pricing.margin(), procedureId).update();
        if (changed == 0) throw missing();
    }

    private static ResponseStatusException missing() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Procedimento indisponível.");
    }
}
