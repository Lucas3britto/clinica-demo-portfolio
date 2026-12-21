package br.com.sistemaintegrado;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class StaffAccountControllerTest {
    @Test void rejectsShortReplacementBeforeUpdatingDatabase() {
        var db = mock(JdbcClient.class);
        var encoder = mock(PasswordEncoder.class);
        var controller = new StaffAccountController(db, encoder);
        var failure = assertThrows(ResponseStatusException.class,
            () -> controller.edit("portfolio", new StaffAccountController.AccountEdit("portfolio", "short")));
        assertEquals(400, failure.getStatusCode().value());
        verifyNoInteractions(db, encoder);
    }
    @Test void rejectsOversizedUtf8Replacement() {
        var db = mock(JdbcClient.class);
        var encoder = mock(PasswordEncoder.class);
        var controller = new StaffAccountController(db, encoder);
        assertThrows(ResponseStatusException.class,
            () -> controller.edit("portfolio", new StaffAccountController.AccountEdit("portfolio", "á".repeat(37))));
        verifyNoInteractions(db, encoder);
    }
}
