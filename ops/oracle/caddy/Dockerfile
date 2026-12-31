# Caddy con el límite de intentos (mholt/caddy-ratelimit), fijo en un commit revisado.
FROM caddy:2.10-builder AS construccion
RUN xcaddy build --with github.com/mholt/caddy-ratelimit@5625512f24f6f59d6f64fb3aafe5eecff0b286db
FROM caddy:2.10
COPY --from=construccion /usr/bin/caddy /usr/bin/caddy
