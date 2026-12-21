package br.com.sistemaintegrado;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
class ProcedurePackageService {
    private final JdbcClient db;

    ProcedurePackageService(JdbcClient db) {
        this.db = db;
    }

    // Called inside the appointment transaction. The package lock serializes all
    // additions to its pending appointments and ensures the pending count is fresh.
    void reserve(long packageId, long patientId, long procedureId) {
        int remaining = db.sql("""
            SELECT remaining_sessions FROM patient_procedure_packages
            WHERE id = ? AND patient_id = ? AND procedure_id = ? FOR UPDATE
            """).params(packageId, patientId, procedureId).query(Integer.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Selecione um pacote do paciente para este procedimento."));
        long pending = db.sql("""
            SELECT count(*) FROM appointments
            WHERE package_id = ? AND status IN ('SCHEDULED', 'CONFIRMED', 'ARRIVED')
            """).param(packageId).query(Long.class).single();
        if (pending >= remaining) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "O pacote não tem sessões disponíveis para agendar.");
        }
    }

    void lock(long packageId) {
        db.sql("SELECT id FROM patient_procedure_packages WHERE id = ? FOR UPDATE")
            .param(packageId).query(Long.class).single();
    }

    void consume(long packageId) {
        int changed = db.sql("""
            UPDATE patient_procedure_packages SET remaining_sessions = remaining_sessions - 1
            WHERE id = ? AND remaining_sessions > 0
            """).param(packageId).update();
        if (changed == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "O pacote não tem sessões restantes.");
        }
    }
}
