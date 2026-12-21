package br.com.sistemaintegrado;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

@Controller
class PortfolioPageController {
    @GetMapping("/")
    String index() { return "forward:/index.html"; }
}
