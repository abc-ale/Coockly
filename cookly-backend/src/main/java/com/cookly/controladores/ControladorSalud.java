package com.cookly.controladores;

import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class ControladorSalud {

    /** Hasta qué momento (en milisegundos) dura la falla simulada. 0 = sin falla. */
    private static final AtomicLong fallaHasta = new AtomicLong(0);

    private static final boolean FALLA_POR_CODIGO = false;
   
    /**
     * Health check de Render ({@code healthCheckPath}). Siempre 200:
     * si este path falla, Render reinicia el servicio y se corta la demo.
     */
    @GetMapping("/api/v1/salud")
    public Map<String, String> comprobar() {
        return Map.of("estado", "ok");
    }

    /** Lo consulta UptimeRobot y Grafana. Normalmente 200; durante la falla simulada 503. */
    @GetMapping("/api/v1/salud/monitor")
    public ResponseEntity<Map<String, String>> monitor() {
        //if (FALLA_POR_CODIGO || System.currentTimeMillis() < fallaHasta.get()) {
        if (FALLA_POR_CODIGO || System.currentTimeMillis() < fallaHasta.get()) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("estado", "falla simulada"));
        }
        return ResponseEntity.ok(Map.of("estado", "ok"));
    }

    /**
     * Prende o apaga la falla para la demostración del monitoreo.
     * Solo el ADMINISTRADOR puede usarlo (la ruta /api/v1/administracion/** ya lo exige).
     * La falla se apaga sola después de los minutos indicados (entre 1 y 30).
     */
    @PostMapping("/api/v1/administracion/simular-fallo")
    public Map<String, Object> simular(@RequestParam boolean activo, @RequestParam(defaultValue = "10") int minutos) {
        long m = Math.max(1, Math.min(minutos, 30));
        fallaHasta.set(activo ? System.currentTimeMillis() + m * 60_000L : 0);
        return Map.of("fallaSimulada", activo, "minutos", activo ? m : 0);
    }
}
