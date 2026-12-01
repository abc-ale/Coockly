package com.cookly.controladores;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import com.cookly.configuracion.FiltroMantenimiento;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.lang.management.ManagementFactory;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;

/** Estado de los servicios para el panel. Solo ADMINISTRADOR (cae bajo /administracion/**). */
@RestController
@RequestMapping("/api/v1/administracion")
public class ControladorEstadoServicios {

    private final JdbcTemplate jdbc;
    private final boolean cloudinaryListo;
    private final boolean correoListo;

    public ControladorEstadoServicios(JdbcTemplate jdbc,
                                      @Value("${cloudinary.clave-api:}") String claveCloudinary,
                                      @Value("${brevo.api-key:}") String claveBrevo) {
        this.jdbc = jdbc;
        this.cloudinaryListo = !claveCloudinary.isBlank();
        this.correoListo = !claveBrevo.isBlank();
    }

    @PostMapping("/mantenimiento")
    public Map<String, Object> mantenimiento(@RequestParam boolean activo,
                                             @RequestParam(defaultValue = "30") int minutos) {
        FiltroMantenimiento.fijar(activo, minutos);
        return Map.of("activo", FiltroMantenimiento.activo(), "minutosRestantes", FiltroMantenimiento.minutosRestantes());
    }

    @GetMapping("/estado-servicios/chatbot")
    public Map<String, Object> estadoChatbot() {
        long inicio = System.nanoTime();
        boolean ok;
        try {
            HttpClient cliente = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
            HttpRequest peticion = HttpRequest.newBuilder(URI.create("https://cookly-chatbot-jf3m.onrender.com/salud"))
                    .timeout(Duration.ofSeconds(65)).GET().build();
            ok = cliente.send(peticion, HttpResponse.BodyHandlers.discarding()).statusCode() == 200;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            ok = false;
        } catch (Exception e) {
            ok = false;
        }
        long ms = (System.nanoTime() - inicio) / 1_000_000;
        return Map.of("ok", ok, "ms", ms);
    }

    @GetMapping("/estado-servicios")
    public Map<String, Object> estado() {
        long inicio = System.nanoTime();
        boolean bdOk;
        try {
            jdbc.queryForObject("SELECT 1", Integer.class);
            bdOk = true;
        } catch (Exception e) {
            bdOk = false;
        }
        long bdMs = (System.nanoTime() - inicio) / 1_000_000;
        long minutosActiva = ManagementFactory.getRuntimeMXBean().getUptime() / 60_000;
        return Map.of(
                "api", Map.of("ok", true, "minutosActiva", minutosActiva),
                "baseDatos", Map.of("ok", bdOk, "ms", bdMs),
                "cloudinary", Map.of("ok", cloudinaryListo),
                "correo", Map.of("ok", correoListo),
                "mantenimiento", Map.of("activo", FiltroMantenimiento.activo(), "minutosRestantes", FiltroMantenimiento.minutosRestantes()));
    }
}