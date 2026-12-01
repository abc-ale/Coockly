package com.cookly.controladores;

import com.cookly.configuracion.FiltroMantenimiento;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** Público y de solo lectura: lo consulta la página de mantenimiento. No expone nada sensible. */
@RestController
public class ControladorMantenimiento {

    @GetMapping("/api/v1/mantenimiento")
    public Map<String, Object> estado() {
        return Map.of("activo", FiltroMantenimiento.activo(),
                "segundosRestantes", FiltroMantenimiento.segundosRestantes());
    }
}