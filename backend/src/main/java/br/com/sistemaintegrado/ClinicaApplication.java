package br.com.sistemaintegrado;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@SpringBootApplication
public class ClinicaApplication {
    public static void main(String[] args) {
        SpringApplication.run(ClinicaApplication.class, args);
    }
}

@RestController
@RequestMapping("/api")
class ClinicController {
    private final JdbcClient db;

    private final ProcedurePackageService packages;

    ClinicController(JdbcClient db, ProcedurePackageService packages) {
        this.db = db;
        this.packages = packages;
    }

    record PatientInput(@NotBlank @Size(max = 160) String name, @NotBlank @Size(max = 32) String phone) {}
    record ResourceInput(@NotBlank @Size(max = 160) String name, Integer duration,
                         @Size(max = 1000) String description,
                         @DecimalMin("0") @Digits(integer = 10, fraction = 2) BigDecimal price) {}
    record AppointmentInput(@Positive long patientId, @Positive long professionalId, @Positive long roomId,
                            @Positive long procedureId, @NotNull LocalDateTime startsAt, @Size(max = 1000) String notes,
                            @Positive Long packageId) {}
    record StatusInput(@NotNull Status status) {}
    record RescheduleInput(@NotNull LocalDateTime startsAt) {}

    enum Status { SCHEDULED, CONFIRMED, ARRIVED, COMPLETED, CANCELED }

    enum Catalog {
        PROFESSIONALS("professionals"), ROOMS("rooms"), PROCEDURES("procedures");
        final String table;
        Catalog(String table) { this.table = table; }
    }

    @GetMapping("/patients")
    List<Map<String, Object>> patients() {
        return db.sql("SELECT id, name, phone, EXISTS (SELECT 1 FROM patient_intakes i WHERE i.patient_id = patients.id) AS has_intake FROM patients WHERE archived_at IS NULL ORDER BY name, id").query().listOfRows();
    }

    @PostMapping("/patients")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, Object> addPatient(@Valid @RequestBody PatientInput input) {
        return db.sql("INSERT INTO patients(name, phone) VALUES (?, ?) RETURNING id, name, phone")
            .params(input.name().strip(), input.phone().strip()).query().singleRow();
    }

    @GetMapping("/catalog/{catalog}")
    List<Map<String, Object>> resources(@PathVariable Catalog catalog) {
        String columns = catalog == Catalog.PROCEDURES
            ? "id, name, duration_minutes, archived_at, description, price"
            : "*";
        return db.sql("SELECT " + columns + " FROM " + catalog.table + " WHERE archived_at IS NULL ORDER BY name, id").query().listOfRows();
    }

    @PostMapping("/catalog/{catalog}")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, Object> addResource(@PathVariable Catalog catalog, @Valid @RequestBody ResourceInput input) {
        if (catalog == Catalog.PROCEDURES) {
            return db.sql("""
                INSERT INTO procedures(name, duration_minutes, description, price)
                VALUES (:name, :duration, :description, :price)
                RETURNING id, name, duration_minutes, archived_at, description, price
                """).param("name", input.name().strip()).param("duration", duration(input))
                .param("description", input.description() == null ? "" : input.description().strip())
                .param("price", input.price())
                .query().singleRow();
        }
        return db.sql("INSERT INTO " + catalog.table + "(name) VALUES (?) RETURNING *")
            .param(input.name().strip()).query().singleRow();
    }

    static int duration(ResourceInput input) {
        if (input.duration() == null || input.duration() < 5 || input.duration() > 720) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe uma duração entre 5 e 720 minutos.");
        }
        return input.duration();
    }

    @GetMapping("/appointments")
    List<Map<String, Object>> appointments(@RequestParam @org.springframework.format.annotation.DateTimeFormat(iso = org.springframework.format.annotation.DateTimeFormat.ISO.DATE) LocalDate date,
                                          @RequestParam(defaultValue = "0") long professionalId,
                                          @RequestParam(defaultValue = "0") long roomId) {
        return db.sql("""
            SELECT a.id, a.room_id, a.starts_at, a.ends_at, a.status, a.notes, a.package_id,
                   p.name AS patient, f.name AS professional, r.name AS room, s.name AS procedure
            FROM appointments a
            JOIN patients p ON p.id = a.patient_id
            JOIN professionals f ON f.id = a.professional_id
            JOIN rooms r ON r.id = a.room_id
            JOIN procedures s ON s.id = a.procedure_id
            WHERE p.archived_at IS NULL AND a.starts_at < :tomorrow AND a.ends_at > :today
              AND (:professional = 0 OR a.professional_id = :professional)
              AND (:room = 0 OR a.room_id = :room)
            ORDER BY a.starts_at, a.id
            """).param("today", date.atStartOfDay()).param("tomorrow", date.plusDays(1).atStartOfDay())
            .param("professional", professionalId).param("room", roomId)
            .query((row, index) -> {
                Map<String, Object> result = new java.util.LinkedHashMap<String, Object>();
                result.put("id", row.getLong("id"));
                result.put("room_id", row.getLong("room_id"));
                result.put("starts_at", row.getObject("starts_at", LocalDateTime.class));
                result.put("ends_at", row.getObject("ends_at", LocalDateTime.class));
                result.put("status", row.getString("status"));
                result.put("notes", row.getString("notes"));
                result.put("patient", row.getString("patient"));
                result.put("professional", row.getString("professional"));
                result.put("room", row.getString("room"));
                result.put("procedure", row.getString("procedure"));
                result.put("package_id", row.getObject("package_id", Long.class));
                return result;
            }).list();
    }

    @PostMapping("/appointments")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String, Long> schedule(@Valid @RequestBody AppointmentInput input) {
        requireActive("patients", input.patientId());
        requireActive("professionals", input.professionalId());
        requireActive("rooms", input.roomId());
        requireActive("procedures", input.procedureId());
        if (input.packageId() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selecione um pacote do paciente com sessões disponíveis.");
        }
        packages.reserve(input.packageId(), input.patientId(), input.procedureId());
        return db.sql("""
            INSERT INTO appointments(patient_id, professional_id, room_id, procedure_id, starts_at, ends_at, notes, package_id)
            SELECT :patient, :professional, :room, id, :start,
                   CAST(:start AS timestamp) + duration_minutes * interval '1 minute', :notes, :package
            FROM procedures WHERE id = :procedure RETURNING id
            """).param("patient", input.patientId()).param("professional", input.professionalId())
            .param("room", input.roomId()).param("procedure", input.procedureId()).param("start", input.startsAt())
            .param("notes", input.notes() == null ? "" : input.notes().strip()).param("package", input.packageId())
            .query(Long.class).optional().map(id -> Map.of("id", id))
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Procedimento inválido."));
    }

    private void requireActive(String table, long id) {
        if (db.sql("SELECT id FROM " + table + " WHERE id = ? AND archived_at IS NULL FOR SHARE")
            .param(id).query(Long.class).optional().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selecione cadastros ativos para agendar.");
        }
    }

    @PatchMapping("/appointments/{id}/reschedule")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void reschedule(@PathVariable long id, @Valid @RequestBody RescheduleInput input) {
        var rows = db.sql("""
            SELECT patient_id, professional_id, room_id, procedure_id FROM appointments
            WHERE id = ? AND status IN ('SCHEDULED', 'CONFIRMED')
            """).param(id).query().listOfRows();
        ensureChanged(rows.size());
        var booking = rows.getFirst();
        requireActive("patients", ((Number) booking.get("patient_id")).longValue());
        requireActive("professionals", ((Number) booking.get("professional_id")).longValue());
        requireActive("rooms", ((Number) booking.get("room_id")).longValue());
        requireActive("procedures", ((Number) booking.get("procedure_id")).longValue());
        int changed = db.sql("""
            UPDATE appointments
            SET starts_at = :start, ends_at = CAST(:start AS timestamp) + (ends_at - starts_at),
                status = 'SCHEDULED'
            WHERE id = :id AND status IN ('SCHEDULED', 'CONFIRMED')
              AND EXISTS (SELECT 1 FROM patients p WHERE p.id = patient_id AND p.archived_at IS NULL)
              AND EXISTS (SELECT 1 FROM professionals p WHERE p.id = professional_id AND p.archived_at IS NULL)
              AND EXISTS (SELECT 1 FROM rooms r WHERE r.id = room_id AND r.archived_at IS NULL)
              AND EXISTS (SELECT 1 FROM procedures s WHERE s.id = procedure_id AND s.archived_at IS NULL)
            """).param("start", input.startsAt()).param("id", id).update();
        ensureChanged(changed);
    }

    @PatchMapping("/appointments/{id}/status")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void status(@PathVariable long id, @Valid @RequestBody StatusInput input) {
        int changed = switch (input.status()) {
            case CONFIRMED -> db.sql("UPDATE appointments SET status = 'CONFIRMED' WHERE id = ? AND status = 'SCHEDULED' AND EXISTS (SELECT 1 FROM patients p WHERE p.id = patient_id AND p.archived_at IS NULL)")
                .param(id).update();
            case ARRIVED, CANCELED -> db.sql("""
                UPDATE appointments SET status = ? WHERE id = ? AND status IN ('SCHEDULED', 'CONFIRMED')
                    AND EXISTS (SELECT 1 FROM patients p WHERE p.id = patient_id AND p.archived_at IS NULL)
                """).params(input.status().name(), id).update();
            case COMPLETED -> complete(id);
            case SCHEDULED -> 0;
        };
        ensureChanged(changed);
    }

    private int complete(long id) {
        // Lock in the same order used by booking: patient, package, then appointment.
        var bookings = db.sql("""
            SELECT a.package_id FROM appointments a
            JOIN patients p ON p.id = a.patient_id AND p.archived_at IS NULL
            WHERE a.id = ? AND a.status = 'ARRIVED' FOR SHARE OF p
            """).param(id).query().listOfRows();
        if (bookings.isEmpty()) return 0;
        Long packageId = (Long) bookings.getFirst().get("package_id");
        if (packageId != null) packages.lock(packageId);

        int changed = db.sql("""
            UPDATE appointments SET status = 'COMPLETED' WHERE id = ? AND status = 'ARRIVED'
            """).param(id).update();
        if (changed == 1 && packageId != null) packages.consume(packageId);
        return changed;
    }

    private static void ensureChanged(int changed) {
        if (changed == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "A ação não está disponível para este agendamento.");
        }
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    org.springframework.http.ResponseEntity<Map<String, String>> integrity(DataIntegrityViolationException failure) {
        String state = failure.getMostSpecificCause() instanceof SQLException sql ? sql.getSQLState() : "";
        if ("23P01".equals(state)) {
            if (failure.getMostSpecificCause().getMessage().contains("AGENDA_BLOCK_CONFLICT")
                || failure.getMostSpecificCause().getMessage().contains("Horário bloqueado na agenda.")) {
                return org.springframework.http.ResponseEntity.status(409)
                    .body(Map.of("message", "Horário bloqueado na agenda."));
            }
            return org.springframework.http.ResponseEntity.status(409)
                .body(Map.of("message", "Já existe um agendamento nesse horário para o profissional, a sala ou o paciente."));
        }
        if ("23505".equals(state)) {
            return org.springframework.http.ResponseEntity.status(409)
                .body(Map.of("message", "Já existe um cadastro com esse nome."));
        }
        return org.springframework.http.ResponseEntity.badRequest()
            .body(Map.of("message", "Confira os dados e selecione cadastros válidos."));
    }

    @ExceptionHandler(ResponseStatusException.class)
    org.springframework.http.ResponseEntity<Map<String, String>> rejected(ResponseStatusException failure) {
        return org.springframework.http.ResponseEntity.status(failure.getStatusCode())
            .body(Map.of("message", failure.getReason()));
    }
}
