package com.cookly.configuracion;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Set;
import java.util.concurrent.atomic.AtomicLong;

/** Modo mantenimiento: solo desvía la entrada web ("/" y "/admin"). La API, la app y los monitores no se tocan. */
@Component
public class FiltroMantenimiento extends OncePerRequestFilter {

    private static final AtomicLong hasta = new AtomicLong(0);
    private static final Set<String> ENTRADAS = Set.of("/", "/admin", "/admin/");

    public static boolean activo() {
        return System.currentTimeMillis() < hasta.get();
    }

    public static long segundosRestantes() {
        long ms = hasta.get() - System.currentTimeMillis();
        return ms <= 0 ? 0 : (ms + 999) / 1000;
    }

    public static long minutosRestantes() {
        long ms = hasta.get() - System.currentTimeMillis();
        return ms <= 0 ? 0 : (ms + 59_999) / 60_000;
    }

    public static void fijar(boolean activo, int minutos) {
        long m = Math.max(1, Math.min(minutos, 30));
        hasta.set(activo ? System.currentTimeMillis() + m * 60_000L : 0);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain cadena)
            throws ServletException, IOException {
        if (activo() && "GET".equals(req.getMethod()) && ENTRADAS.contains(req.getRequestURI())) {
            res.setStatus(302);
            res.setHeader("Location", "/admin/mantenimiento.html");
            return;
        }
        cadena.doFilter(req, res);
    }
}