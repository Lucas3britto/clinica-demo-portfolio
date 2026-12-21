package br.com.sistemaintegrado;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.security.Principal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
class ClinicAdminController {
    private final JdbcClient db;

    ClinicAdminController(JdbcClient db) {
        this.db = db;
    }

    record ArchiveInput(@NotBlank @Size(max = 500) String reason) {}
    record PatientEdit(@NotBlank @Size(max = 160) String name, @NotBlank @Size(max = 32) String phone,
        @Pattern(regexp = "[0-9]{11}|^$") String cpf, @Email @Size(max = 254) String email,
        @PastOrPresent LocalDate birthDate, @Size(max = 32) String maritalStatus,
        @Size(max = 120) String occupation, @Size(max = 32) String referralSource,
        @Size(max = 200) String addressLine, @Size(max = 100) String addressCity,
        @Pattern(regexp = "[A-Z]{2}|^$") String addressState, @Pattern(regexp = "[0-9]{8}|^$") String addressPostcode) {}

    @GetMapping("/patients/{id}/edit")
    Map<String, Object> editPatientDetails(@PathVariable long id) {
        var rows = db.sql("""
            SELECT id, name, phone, cpf, email, birth_date, marital_status, occupation,
                   referral_source, address_line, address_city, address_state, address_postcode
            FROM patients WHERE id = ? AND archived_at IS NULL
            """).param(id).query().listOfRows();
        if (rows.isEmpty()) throw missing();
        return rows.getFirst();
    }

    @PutMapping("/patients/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void editPatient(@PathVariable long id, @Valid @RequestBody PatientEdit data) {
        if (optional(data.cpf()) != null && !PatientIntakeController.validCpf(data.cpf())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe um CPF válido.");
        }
        int changed = db.sql("""
            UPDATE patients SET name = :name, phone = :phone, cpf = :cpf, email = :email, birth_date = :birth,
                marital_status = :marital, occupation = :occupation, referral_source = :referral,
                address_line = :address, address_city = :city, address_state = :state, address_postcode = :postcode
            WHERE id = :id AND archived_at IS NULL
            """).param("name", data.name().strip()).param("phone", data.phone().strip())
            .param("cpf", optional(data.cpf())).param("email", optional(data.email())).param("birth", data.birthDate())
            .param("marital", optional(data.maritalStatus())).param("occupation", optional(data.occupation()))
            .param("referral", optional(data.referralSource())).param("address", optional(data.addressLine()))
            .param("city", optional(data.addressCity())).param("state", optional(data.addressState()))
            .param("postcode", optional(data.addressPostcode())).param("id", id).update();
        if (changed == 0) throw missing();
    }

    @GetMapping("/patients/trash")
    List<Map<String, Object>> trash() {
        return db.sql("""
            SELECT id, name, phone, archived_at, archived_reason, archived_by
            FROM patients WHERE archived_at IS NOT NULL ORDER BY archived_at DESC, id
            """).query().listOfRows();
    }

    @DeleteMapping("/patients/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void archivePatient(@PathVariable long id, @Valid @RequestBody ArchiveInput data, Principal staff) {
        int changed = db.sql("""
            UPDATE patients SET archived_at = now(), archived_reason = ?, archived_by = ?
            WHERE id = ? AND archived_at IS NULL
            """).params(data.reason().strip(), staff.getName(), id).update();
        if (changed == 0) throw missing();
        db.sql("""
            UPDATE appointments SET status = 'CANCELED'
            WHERE patient_id = ? AND status IN ('SCHEDULED', 'CONFIRMED')
              AND ends_at > (now() AT TIME ZONE 'America/Sao_Paulo')
            """).param(id).update();
    }

    @PatchMapping("/patients/{id}/restore")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void restorePatient(@PathVariable long id) {
        int changed = db.sql("""
            UPDATE patients SET archived_at = NULL, archived_reason = NULL, archived_by = NULL
            WHERE id = ? AND archived_at IS NOT NULL
            """).param(id).update();
        if (changed == 0) throw missing();
    }

    @PutMapping("/catalog/{catalog}/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void editResource(@PathVariable ClinicController.Catalog catalog, @PathVariable long id,
                      @Valid @RequestBody ClinicController.ResourceInput input) {
        int changed = catalog == ClinicController.Catalog.PROCEDURES
            ? db.sql("""
                UPDATE procedures SET name = :name, duration_minutes = :duration,
                    description = COALESCE(:description, description), price = COALESCE(:price, price)
                WHERE id = :id AND archived_at IS NULL
                """).param("name", input.name().strip()).param("duration", ClinicController.duration(input))
                .param("description", optionalDescription(input.description())).param("price", input.price())
                .param("id", id).update()
            : db.sql("UPDATE " + catalog.table + " SET name = ? WHERE id = ? AND archived_at IS NULL")
                .params(input.name().strip(), id).update();
        if (changed == 0) throw missing();
    }

    @DeleteMapping("/catalog/{catalog}/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void archiveResource(@PathVariable ClinicController.Catalog catalog, @PathVariable long id) {
        int changed = db.sql("UPDATE " + catalog.table + " SET archived_at = now() WHERE id = ? AND archived_at IS NULL")
            .param(id).update();
        if (changed == 0) throw missing();
        String column = switch (catalog) {
            case PROFESSIONALS -> "professional_id";
            case ROOMS -> "room_id";
            case PROCEDURES -> "procedure_id";
        };
        if (db.sql("SELECT 1 FROM appointments WHERE " + column + """
                 = ? AND status <> 'CANCELED' AND ends_at > (now() AT TIME ZONE 'America/Sao_Paulo')
                 LIMIT 1
                """).param(id).query(Integer.class).optional().isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Há agendamentos em andamento ou futuros para este cadastro. Resolva-os antes de excluir.");
        }
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> rejected(ResponseStatusException failure) {
        return ResponseEntity.status(failure.getStatusCode()).body(Map.of("message", failure.getReason()));
    }

    @ExceptionHandler(DuplicateKeyException.class)
    ResponseEntity<Map<String, String>> duplicate() {
        return ResponseEntity.status(409).body(Map.of("message", "Já existe um cadastro com esse nome ou CPF."));
    }

    private static String optionalDescription(String value) {
        return value == null ? null : value.strip();
    }

    private static String optional(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    private static ResponseStatusException missing() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Cadastro indisponível.");
    }
}
