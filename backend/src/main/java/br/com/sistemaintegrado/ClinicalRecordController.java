package br.com.sistemaintegrado;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.io.IOException;
import java.security.Principal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/patients/{patientId}/clinical-entries")
class ClinicalRecordController {
    private final JdbcClient db;

    private final PatientWorkspaceController workspace;

    ClinicalRecordController(JdbcClient db, PatientWorkspaceController workspace) {
        this.db = db;
        this.workspace = workspace;
    }

    enum Kind { EVOLUTION, ASSESSMENT, PROCEDURE, PRESCRIPTION, MEDICAL_NOTE }
    enum Action { PIN, UNPIN, ARCHIVE, RESTORE }
    record Entry(@NotNull Kind kind, @NotBlank @Size(max = 160) String title,
                 @NotBlank @Size(max = 10000) String content, @NotNull @PastOrPresent LocalDateTime occurredAt,
                 @Positive Long professionalId, @Positive Long appointmentId, @Positive Long documentId) {}
    record Note(@NotBlank @Size(max = 2500) String content) {}
    record Change(@NotNull Action action) {}

    @GetMapping
    Map<String, Object> list(@PathVariable long patientId) {
        var entries = db.sql("""
            SELECT e.id, e.kind, e.title, e.content, CAST(e.occurred_at AS text) AS occurred_at, e.created_by, e.created_at,
                   e.pinned_at, e.archived_at, e.appointment_id, e.document_id, e.photo_document_id, ph.content_type AS photo_content_type,
                   f.id AS professional_id, f.name AS professional, d.title AS document_title, d.content_type
            FROM patient_clinical_entries e
            JOIN patients p ON p.id = e.patient_id AND p.archived_at IS NULL
            LEFT JOIN professionals f ON f.id = e.professional_id
            LEFT JOIN patient_documents d ON d.id = e.document_id
            LEFT JOIN patient_documents ph ON ph.id = e.photo_document_id AND ph.patient_id = e.patient_id
            WHERE e.patient_id = ?
            ORDER BY e.pinned_at DESC NULLS LAST, e.occurred_at DESC, e.id DESC
            """).param(patientId).query().listOfRows();
        var notes = db.sql("""
            SELECT n.id, n.entry_id, n.content, n.created_by, n.created_at
            FROM patient_clinical_notes n
            JOIN patient_clinical_entries e ON e.id = n.entry_id
            JOIN patients p ON p.id = e.patient_id AND p.archived_at IS NULL
            WHERE e.patient_id = ? ORDER BY n.id
            """).param(patientId).query().listOfRows();
        var appointments = db.sql("""
            SELECT a.id, CAST(a.starts_at AS text) AS starts_at, a.status, s.name AS procedure
            FROM appointments a JOIN patients p ON p.id = a.patient_id AND p.archived_at IS NULL
            JOIN procedures s ON s.id = a.procedure_id
            WHERE a.patient_id = ? AND a.status <> 'CANCELED' ORDER BY a.starts_at DESC, a.id DESC
            """).param(patientId).query().listOfRows();
        var documents = db.sql("""
            SELECT d.id, d.title FROM patient_documents d
            JOIN patients p ON p.id = d.patient_id AND p.archived_at IS NULL
            WHERE d.patient_id = ? ORDER BY d.id DESC
            """).param(patientId).query().listOfRows();
        return Map.of("entries", entries, "notes", notes, "appointments", appointments, "documents", documents);
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String, Long> add(@PathVariable long patientId, @Valid @RequestBody Entry entry, Principal staff) {
        return Map.of("id", createEntry(patientId, entry, entry.documentId(), null, staff));
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional(rollbackFor = IOException.class)
    public Map<String, Long> addWithFiles(@PathVariable long patientId, @Valid @RequestPart Entry entry,
        @RequestPart(required = false) MultipartFile photo, @RequestPart(required = false) MultipartFile document,
        Principal staff) throws IOException {
        lockPatient(patientId);
        if (entry.documentId() != null && document != null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selecione apenas um documento.");
        }
        Long documentId = entry.documentId();
        if (document != null) documentId = workspace.storeDocument(patientId, "Ficha, contratos e documentos", document, staff, false);
        Long photoId = photo == null ? null : workspace.storeDocument(patientId, "Registro fotográfico", photo, staff, true);
        return Map.of("id", createEntry(patientId, entry, documentId, photoId, staff));
    }

    private long createEntry(long patientId, Entry entry, Long documentId, Long photoId, Principal staff) {
        lockPatient(patientId);
        if (entry.professionalId() != null && db.sql("SELECT id FROM professionals WHERE id = ? AND archived_at IS NULL FOR SHARE")
            .param(entry.professionalId()).query(Long.class).optional().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selecione uma profissional ativa.");
        }
        if (entry.appointmentId() != null && db.sql("""
            SELECT id FROM appointments WHERE id = ? AND patient_id = ? AND status <> 'CANCELED' FOR SHARE
            """).params(entry.appointmentId(), patientId).query(Long.class).optional().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selecione um agendamento válido desta paciente.");
        }
        if (documentId != null && db.sql("SELECT id FROM patient_documents WHERE id = ? AND patient_id = ?")
            .params(documentId, patientId).query(Long.class).optional().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selecione um documento desta paciente.");
        }
        return db.sql("""
            INSERT INTO patient_clinical_entries(patient_id, professional_id, appointment_id, document_id, photo_document_id,
                kind, title, content, occurred_at, created_by)
            VALUES (:patient, :professional, :appointment, :document, :photo, :kind, :title, :content, :date, :author)
            RETURNING id
            """).param("patient", patientId).param("professional", entry.professionalId())
            .param("appointment", entry.appointmentId()).param("document", documentId).param("photo", photoId)
            .param("kind", entry.kind().name()).param("title", entry.title().strip()).param("content", entry.content().strip())
            .param("date", entry.occurredAt()).param("author", staff.getName()).query(Long.class).single();
    }

    @PostMapping("/{entryId}/notes")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void addNote(@PathVariable long patientId, @PathVariable long entryId,
                        @Valid @RequestBody Note note, Principal staff) {
        lockPatient(patientId);
        if (db.sql("""
            SELECT id FROM patient_clinical_entries WHERE id = ? AND patient_id = ? AND archived_at IS NULL FOR SHARE
            """).params(entryId, patientId).query(Long.class).optional().isEmpty()) throw unavailable();
        db.sql("INSERT INTO patient_clinical_notes(entry_id, content, created_by) VALUES (?, ?, ?)")
            .params(entryId, note.content().strip(), staff.getName()).update();
    }

    @PatchMapping("/{entryId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void change(@PathVariable long patientId, @PathVariable long entryId, @Valid @RequestBody Change change) {
        lockPatient(patientId);
        String update = switch (change.action()) {
            case PIN -> "SET pinned_at = now() WHERE archived_at IS NULL";
            case UNPIN -> "SET pinned_at = NULL WHERE archived_at IS NULL";
            case ARCHIVE -> "SET archived_at = now(), pinned_at = NULL WHERE archived_at IS NULL";
            case RESTORE -> "SET archived_at = NULL WHERE archived_at IS NOT NULL";
        };
        if (db.sql("UPDATE patient_clinical_entries " + update + " AND id = ? AND patient_id = ?")
            .params(entryId, patientId).update() != 1) throw unavailable();
    }

    private void lockPatient(long patientId) {
        if (db.sql("SELECT id FROM patients WHERE id = ? AND archived_at IS NULL FOR SHARE")
            .param(patientId).query(Long.class).optional().isEmpty()) throw unavailable();
    }

    private static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Paciente ou registro indisponível.");
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<Map<String, String>> tooLarge() {
        return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE).body(Map.of("message", "Cada arquivo pode ter até 10 MB."));
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> rejected(ResponseStatusException error) {
        return ResponseEntity.status(error.getStatusCode()).body(Map.of("message", error.getReason()));
    }
}
