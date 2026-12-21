package br.com.sistemaintegrado;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import java.util.concurrent.atomic.AtomicBoolean;
import static org.junit.jupiter.api.Assertions.*;

class PortfolioReadOnlyFilterTest {
    private void check(String method, String path, int status, boolean pass) throws Exception {
        var request = new MockHttpServletRequest(method, path);
        request.setServletPath(path);
        var response = new MockHttpServletResponse();
        var called = new AtomicBoolean();
        new PortfolioReadOnlyFilter(true).doFilter(request, response, (req, res) -> called.set(true));
        assertEquals(status, response.getStatus());
        assertEquals(pass, called.get());
    }
    @Test void permitsReadingAndAuthentication() throws Exception {
        check("GET", "/api/patients", 200, true);
        check("POST", "/api/auth/login", 200, true);
        check("POST", "/api/auth/logout", 200, true);
    }
    @Test void rejectsChangesAndUploads() throws Exception {
        check("POST", "/api/patients", 403, false);
        check("PATCH", "/api/admin/staff-accounts/demo", 403, false);
        check("DELETE", "/api/patients/1", 403, false);
        check("POST", "/api/patients/1/attachments", 403, false);
    }
    @Test void rejectsPublicIntakeAndInvitations() throws Exception {
        check("GET", "/api/public/intake/example", 403, false);
        check("POST", "/api/public/intake/example", 403, false);
        check("POST", "/api/intake-links", 403, false);
    }
}
