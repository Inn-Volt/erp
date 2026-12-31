# La puerta de los archivos (servidor.mjs): solo Node, sin paquetes que instalar.
FROM node:22-alpine
WORKDIR /srv
COPY reglas.mjs servidor.mjs ./
USER node
EXPOSE 4000
CMD ["node", "servidor.mjs"]
