package br.com.sistemaintegrado;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.LocalDate;
import java.util.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
class PatientIntakeController {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String ACKNOWLEDGEMENT = "intake-v2";
    private static final String IMAGE_TERMS = "image-v1";
    private final JdbcClient db;
    private final ObjectMapper json;
    private final List<Question> questions;

    PatientIntakeController(JdbcClient db, ObjectMapper json) throws IOException {
        this.db = db;
        this.json = json;
        try (var input = new ClassPathResource("intake-questions.json").getInputStream()) {
            questions = json.readValue(input, new TypeReference<>() {});
        }
    }

    record Question(String id, String label, List<String> options, boolean required) {}
    record SignaturePoint(@NotNull @Min(0) @Max(1000) Integer x, @NotNull @Min(0) @Max(1000) Integer y) {}
    record IntakeInput(
        @NotBlank @Size(max = 160) String name,
        @NotBlank @Pattern(regexp = "[+0-9() .-]{10,32}") String phone,
        @NotBlank @Pattern(regexp = "[0-9]{11}") String cpf,
        @Email @Size(max = 254) String email,
        @NotNull @PastOrPresent LocalDate birthDate,
        @Size(max = 32) String maritalStatus,
        @Size(max = 120) String occupation,
        @Size(max = 32) String referralSource,
        @NotBlank @Size(max = 200) String addressLine,
        @NotBlank @Size(max = 100) String addressCity,
        @NotBlank @Pattern(regexp = "[A-Z]{2}") String addressState,
        @NotBlank @Pattern(regexp = "[0-9]{8}") String addressPostcode,
        @NotNull @Size(max = 40) Map<String, @NotNull @Size(max = 2000) String> answers,
        @AssertTrue boolean acknowledged,
        @NotNull Boolean imageAuthorized,
        @AssertTrue boolean imageTermsAcknowledged,
        @NotNull @Size(min = 1, max = 40) List<@NotNull @Size(min = 1, max = 1000) List<@NotNull @Valid SignaturePoint>> signature
    ) {}

    @PostMapping("/intake-links")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, String> createLink() {
        byte[] secret = new byte[32];
        RANDOM.nextBytes(secret);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(secret);
        db.sql("INSERT INTO intake_links(token_hash, expires_at) VALUES (?, now() + interval '7 days')")
            .param(hash(token)).update();
        return Map.of("token", token);
    }

    @GetMapping("/public/intake/{token}")
    List<Question> intake(@PathVariable String token) {
        String hash = tokenHash(token);
        if (db.sql("""
            SELECT 1 FROM intake_links WHERE token_hash = ? AND consumed_at IS NULL AND expires_at > now()
            """).param(hash).query(Integer.class).optional().isEmpty()) {
            throw unavailable();
        }
        return questions;
    }

    @PostMapping("/public/intake/{token}")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional(rollbackFor = IOException.class)
    public void submit(@PathVariable String token, @Valid @RequestBody IntakeInput data) throws IOException {
        String hash = tokenHash(token);
        int claimed = db.sql("""
            UPDATE intake_links SET consumed_at = now()
            WHERE token_hash = ? AND consumed_at IS NULL AND expires_at > now()
            """).param(hash).update();
        if (claimed != 1) throw unavailable();

        if (!validCpf(data.cpf())) throw badRequest("Informe um CPF válido.");
        int phoneLength = data.phone().replaceAll("[^0-9]", "").length();
        if (phoneLength < 10 || phoneLength > 15) throw badRequest("Informe um telefone válido.");
        if (data.birthDate().isBefore(LocalDate.of(1900, 1, 1))) throw badRequest("Confira a data de nascimento.");

        Map<String, String> answers = new LinkedHashMap<>();
        for (Question question : questions) {
            String value = data.answers().getOrDefault(question.id(), "").strip();
            if ((question.required() && value.isEmpty()) ||
                (!value.isEmpty() && question.options() != null && !question.options().contains(value))) {
                throw badRequest("Confira a resposta para: " + question.label());
            }
            if (!value.isEmpty()) answers.put(question.id(), value);
        }

        var points = data.signature().stream().flatMap(List::stream).toList();
        if (points.size() > 4000 || data.signature().stream().noneMatch(stroke -> {
            SignaturePoint start = stroke.getFirst();
            return stroke.stream().anyMatch(point -> Math.hypot(point.x() - start.x(), point.y() - start.y()) >= 12);
        })) {
            throw badRequest("Desenhe sua assinatura antes de enviar.");
        }
        String answerJson = json.writeValueAsString(answers);
        String signatureJson = json.writeValueAsString(data.signature());
        long patientId;
        try {
            patientId = db.sql("""
                INSERT INTO patients(name, phone, cpf, email, birth_date, marital_status, occupation,
                    referral_source, address_line, address_city, address_state, address_postcode)
                VALUES (:name, :phone, :cpf, :email, :birth, :marital, :occupation, :source, :address, :city, :state, :postcode)
                RETURNING id
                """).param("name", data.name().strip()).param("phone", data.phone().strip()).param("cpf", data.cpf())
                .param("email", optional(data.email())).param("birth", data.birthDate())
                .param("marital", optional(data.maritalStatus())).param("occupation", optional(data.occupation()))
                .param("source", optional(data.referralSource())).param("address", data.addressLine().strip())
                .param("city", data.addressCity().strip()).param("state", data.addressState())
                .param("postcode", data.addressPostcode()).query(Long.class).single();
        } catch (DuplicateKeyException failure) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Não foi possível concluir este cadastro. Entre em contato com a clínica.");
        }

        db.sql("""
            INSERT INTO patient_intakes(patient_id, answers, acknowledgement_version, signature, image_authorized, image_terms_version)
            VALUES (?, CAST(? AS jsonb), ?, CAST(? AS jsonb), ?, ?)
            """).params(patientId, answerJson, ACKNOWLEDGEMENT, signatureJson, data.imageAuthorized(), IMAGE_TERMS).update();
        db.sql("UPDATE intake_links SET patient_id = ? WHERE token_hash = ?").params(patientId, hash).update();
    }

    @GetMapping("/patients/{id}/intake")
    Map<String, Object> detail(@PathVariable long id) throws IOException {
        var rows = db.sql("""
            SELECT p.name, p.phone, p.cpf, p.email, p.birth_date, p.marital_status, p.occupation,
                   p.referral_source, p.address_line, p.address_city, p.address_state, p.address_postcode,
                   i.submitted_at, i.acknowledgement_version, CAST(i.answers AS text) AS answers,
                   CAST(i.signature AS text) AS signature, i.image_authorized, i.image_terms_version
            FROM patients p JOIN patient_intakes i ON i.patient_id = p.id WHERE p.id = ? AND p.archived_at IS NULL
            """).param(id).query().listOfRows();
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Ficha indisponível.");
        Map<String, Object> detail = new LinkedHashMap<>(rows.getFirst());
        detail.put("answers", json.readValue((String) detail.get("answers"), new TypeReference<Map<String, String>>() {}));
        if (detail.get("signature") instanceof String signature) {
            detail.put("signature", json.readTree(signature));
        }
        detail.put("questions", questions);
        return detail;
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String, String>> rejected(ResponseStatusException failure) {
        return ResponseEntity.status(failure.getStatusCode()).body(Map.of("message", failure.getReason()));
    }

    private static String optional(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    private static String tokenHash(String token) {
        if (!token.matches("[A-Za-z0-9_-]{43}")) throw unavailable();
        return hash(token);
    }

    private static String hash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(token.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException failure) {
            throw new IllegalStateException(failure);
        }
    }

    static boolean validCpf(String cpf) {
        if (cpf.chars().allMatch(digit -> digit == cpf.charAt(0))) return false;
        for (int size = 9; size <= 10; size++) {
            int sum = 0;
            for (int index = 0; index < size; index++) sum += (cpf.charAt(index) - '0') * (size + 1 - index);
            int digit = sum * 10 % 11 % 10;
            if (digit != cpf.charAt(size) - '0') return false;
        }
        return true;
    }

    private static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.GONE, "Este link expirou, já foi usado ou não está disponível.");
    }

    private static ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
