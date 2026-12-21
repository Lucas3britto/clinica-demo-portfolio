package br.com.sistemaintegrado;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.Principal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.springframework.http.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/patients/{patientId}")
class PatientWorkspaceController {
    private static final int DOCUMENT_LIMIT = 10 * 1024 * 1024;
    private final JdbcClient db;

    PatientWorkspaceController(JdbcClient db) {
        this.db = db;
    }

    record ChargeInput(@NotBlank @Size(max = 160) String title,
                       @Positive Long procedureId,
                       @NotNull @DecimalMin("0.01") @Digits(integer = 10, fraction = 2) BigDecimal amount) {}
    enum PaymentMethod { PIX, CASH, DEBIT_CARD, CREDIT_CARD, PAYMENT_LINK }
    record PaymentInput(PaymentMethod paymentMethod) {}
    record QuoteInput(@NotBlank @Size(max = 160) String title,
                      @NotBlank @Size(max = 4000) String description,
                      @NotNull @DecimalMin("0.01") @Digits(integer = 10, fraction = 2) BigDecimal amount) {}
    enum QuoteStatus { ACCEPTED, DECLINED }
    record QuoteDecision(@NotNull QuoteStatus status) {}
    record TreatmentPlan(@NotBlank @Size(max = 10000) String content) {}

    @GetMapping("/timeline")
    List<Map<String, Object>> timeline(@PathVariable long patientId) {
        requireActive(patientId, false);
        return db.sql("""
            SELECT a.id, a.starts_at, a.ends_at, a.status, a.notes,
                   f.name AS professional, r.name AS room, s.name AS procedure
            FROM appointments a
            JOIN patients p ON p.id = a.patient_id AND p.archived_at IS NULL
            JOIN professionals f ON f.id = a.professional_id
            JOIN rooms r ON r.id = a.room_id
            JOIN procedures s ON s.id = a.procedure_id
            WHERE a.patient_id = ? ORDER BY a.starts_at DESC, a.id DESC
            """).param(patientId).query((row, index) -> Map.<String, Object>of(
                "id", row.getLong("id"), "starts_at", row.getObject("starts_at", LocalDateTime.class),
                "ends_at", row.getObject("ends_at", LocalDateTime.class), "status", row.getString("status"),
                "notes", row.getString("notes"), "professional", row.getString("professional"),
                "room", row.getString("room"), "procedure", row.getString("procedure"))).list();
    }

    @GetMapping("/charges")
    List<Map<String, Object>> charges(@PathVariable long patientId) {
        requireActive(patientId, false);
        return db.sql("""
            SELECT c.id, c.title, c.amount, c.created_at, c.paid_at, c.payment_method, s.name AS procedure, c.quote_id
            FROM patient_charges c
            JOIN patients p ON p.id = c.patient_id AND p.archived_at IS NULL
            LEFT JOIN procedures s ON s.id = c.procedure_id
            WHERE c.patient_id = ? ORDER BY c.id DESC
            """).param(patientId).query().listOfRows();
    }

    @PostMapping("/charges")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String, Long> addCharge(@PathVariable long patientId, @Valid @RequestBody ChargeInput input) {
        requireActive(patientId, true);
        if (input.procedureId() != null && db.sql("""
            SELECT id FROM procedures WHERE id = ? AND archived_at IS NULL FOR SHARE
            """).param(input.procedureId()).query(Long.class).optional().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selecione um procedimento ativo.");
        }
        long id = db.sql("""
            INSERT INTO patient_charges(patient_id, procedure_id, title, amount)
            VALUES (:patient, :procedure, :title, :amount) RETURNING id
            """).param("patient", patientId).param("procedure", input.procedureId())
            .param("title", input.title().strip()).param("amount", input.amount()).query(Long.class).single();
        return Map.of("id", id);
    }

    @PatchMapping("/charges/{chargeId}/pay")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void pay(@PathVariable long patientId, @PathVariable long chargeId,
                    @RequestBody(required = false) PaymentInput payment) {
        requireActive(patientId, true);
        PaymentMethod method = payment == null ? null : payment.paymentMethod();
        int changed = db.sql("""
            UPDATE patient_charges SET paid_at = now(), payment_method = :method
            WHERE id = :charge AND patient_id = :patient AND paid_at IS NULL
            """).param("method", method == null ? null : method.name())
            .param("charge", chargeId).param("patient", patientId).update();
        if (changed == 0) throw unavailableChange();
    }

    @GetMapping("/quotes")
    List<Map<String, Object>> quotes(@PathVariable long patientId) {
        requireActive(patientId, false);
        return db.sql("""
            SELECT q.id, q.title, q.description, q.amount, q.status, q.created_at, q.resolved_at
            FROM patient_quotes q
            JOIN patients p ON p.id = q.patient_id AND p.archived_at IS NULL
            WHERE q.patient_id = ? ORDER BY (q.status = 'OPEN') DESC, q.id DESC
            """).param(patientId).query().listOfRows();
    }

    @PostMapping("/quotes")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String, Long> addQuote(@PathVariable long patientId, @Valid @RequestBody QuoteInput input) {
        requireActive(patientId, true);
        long id = db.sql("""
            INSERT INTO patient_quotes(patient_id, title, description, amount) VALUES (?, ?, ?, ?) RETURNING id
            """).params(patientId, input.title().strip(), input.description().strip(), input.amount()).query(Long.class).single();
        return Map.of("id", id);
    }

    @PatchMapping("/quotes/{quoteId}/decision")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void decide(@PathVariable long patientId, @PathVariable long quoteId, @Valid @RequestBody QuoteDecision input) {
        requireActive(patientId, true);
        int changed = db.sql("""
            UPDATE patient_quotes SET status = ?, resolved_at = now() WHERE id = ? AND patient_id = ? AND status = 'OPEN'
            """).params(input.status().name(), quoteId, patientId).update();
        if (changed == 0) throw unavailableChange();
        if (input.status() == QuoteStatus.ACCEPTED) {
            db.sql("""
                INSERT INTO patient_charges(patient_id, quote_id, title, amount)
                SELECT patient_id, id, title, amount FROM patient_quotes WHERE id = ? AND patient_id = ?
                """).params(quoteId, patientId).update();
        }
    }

    @GetMapping("/treatment-plan")
    Map<String, Object> plan(@PathVariable long patientId) {
        requireActive(patientId, false);
        var rows = db.sql("""
            SELECT t.content, t.updated_by, t.updated_at FROM patient_treatment_plans t
            JOIN patients p ON p.id = t.patient_id AND p.archived_at IS NULL
            WHERE t.patient_id = ?
            """).param(patientId).query().listOfRows();
        return rows.isEmpty() ? Map.of("content", "") : rows.getFirst();
    }

    @PutMapping("/treatment-plan")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void savePlan(@PathVariable long patientId, @Valid @RequestBody TreatmentPlan input, Principal user) {
        requireActive(patientId, true);
        db.sql("""
            INSERT INTO patient_treatment_plans(patient_id, content, updated_by) VALUES (?, ?, ?)
            ON CONFLICT (patient_id) DO UPDATE SET
                content = EXCLUDED.content, updated_by = EXCLUDED.updated_by, updated_at = now()
            """).params(patientId, input.content().strip(), user.getName()).update();
    }

    @GetMapping("/documents")
    List<Map<String, Object>> documents(@PathVariable long patientId) {
        requireActive(patientId, false);
        return db.sql("""
            SELECT d.id, d.title, d.filename, d.content_type, d.created_at, d.uploaded_by
            FROM patient_documents d JOIN patients p ON p.id = d.patient_id AND p.archived_at IS NULL
            WHERE d.patient_id = ? ORDER BY d.id DESC
            """).param(patientId).query().listOfRows();
    }

    @PostMapping(path = "/documents", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional(rollbackFor = IOException.class)
    public Map<String, Long> upload(@PathVariable long patientId, @RequestParam String title,
                                    @RequestParam MultipartFile file, Principal user) throws IOException {
        return Map.of("id", storeDocument(patientId, title, file, user, false));
    }

    long storeDocument(long patientId, String title, MultipartFile file, Principal user, boolean imageOnly) throws IOException {
        requireActive(patientId, true);
        if (title.isBlank() || title.length() > 160 || file.isEmpty() || file.getSize() > DOCUMENT_LIMIT) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe um título e selecione um arquivo de até 10 MB.");
        }
        byte[] content = file.getBytes();
        String mediaType = detectType(content);
        if (imageOnly && !mediaType.startsWith("image/")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Envie uma foto PNG ou JPEG.");
        }
        String original = file.getOriginalFilename();
        String filename = original == null ? "" : original.replace('\\', '/');
        filename = filename.substring(filename.lastIndexOf('/') + 1).replaceAll("[\\p{Cntrl}]", "").strip();
        if (filename.isEmpty() || filename.length() > 200) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Use um nome de arquivo com até 200 caracteres.");
        }
        long id = db.sql("""
            INSERT INTO patient_documents(patient_id, title, filename, content_type, contents, uploaded_by)
            VALUES (?, ?, ?, ?, ?, ?) RETURNING id
            """).params(patientId, title.strip(), filename, mediaType, content, user.getName()).query(Long.class).single();
        return id;
    }

    @GetMapping("/documents/{documentId}")
    ResponseEntity<byte[]> download(@PathVariable long patientId, @PathVariable long documentId) {
        return db.sql("""
            SELECT d.filename, d.contents FROM patient_documents d
            JOIN patients p ON p.id = d.patient_id AND p.archived_at IS NULL
            WHERE d.id = ? AND d.patient_id = ?
            """).params(documentId, patientId).query((row, index) -> ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                    .filename(row.getString("filename"), StandardCharsets.UTF_8).build().toString())
                .body(row.getBytes("contents"))).optional().orElseThrow(PatientWorkspaceController::missing);
    }

    private void requireActive(long patientId, boolean lock) {
        String query = "SELECT id FROM patients WHERE id = ? AND archived_at IS NULL";
        if (db.sql(lock ? query + " FOR SHARE" : query).param(patientId).query(Long.class).optional().isEmpty()) throw missing();
    }

    private static String detectType(byte[] contents) {
        if (startsWith(contents, 0x25, 0x50, 0x44, 0x46, 0x2D)) return "application/pdf";
        if (startsWith(contents, 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)) return "image/png";
        if (startsWith(contents, 0xFF, 0xD8, 0xFF)) return "image/jpeg";
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Envie um arquivo PDF, PNG ou JPEG.");
    }

    private static boolean startsWith(byte[] content, int... header) {
        if (content.length < header.length) return false;
        for (int i = 0; i < header.length; i++) if (Byte.toUnsignedInt(content[i]) != header[i]) return false;
        return true;
    }

    private static ResponseStatusException unavailableChange() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "O registro não está disponível para esta ação.");
    }

    private static ResponseStatusException missing() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Cadastro ou documento indisponível.");
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> rejected(ResponseStatusException failure) {
        return ResponseEntity.status(failure.getStatusCode()).body(Map.of("message", failure.getReason()));
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<Map<String, String>> tooLarge() {
        return ResponseEntity.status(413).body(Map.of("message", "O arquivo deve ter até 10 MB."));
    }
}
