# Liga Profesional 2027: formato del torneo

Actualizado el 23/12/2026 (fixture sorteado por la AFA el 22/12). **El reglamento 2027 todavía no se publicó**: esto sale de lo que aprobó el Comité Ejecutivo
de la Liga a fines de octubre de 2026, según la prensa. ⚠️ = supuesto nuestro, a revisar cuando salga el reglamento.

Fuentes:
- Doble Amarilla, 29/10/2026: [Punto por punto, cómo se jugará el campeonato de la Liga Profesional 2027](https://www.dobleamarilla.com.ar/liga-/punto-por-punto--como-se-jugara-el-campeonato-de-la-liga-profesional-2027_a6ae3a8aa16fea97ab6228e3c)
- Diario de Cuyo: [La Liga Profesional aprobó el nuevo formato para 2027: todos contra todos](https://www.diariodecuyo.com.ar/pasion-deportiva/la-liga-profesional-aprobo-el-nuevo-formato-2027-todos-contra-todos-y-river-fue-el-unico-que-voto-contra-n6587193)
- Telesol Diario: [La Liga Profesional tendrá un torneo sin zonas desde 2027](https://www.telesoldiario.com/deportes/la-liga-profesional-tendra-un-torneo-sin-zonas-desde-2027)

## Qué cambia respecto de 2026

| | 2026 | 2027 |
|---|---|---|
| Equipos | 30 | 30 |
| Fase regular | 2 zonas de 15 | **Una sola tabla de 30, sin zonas** |
| Fechas | 16 por torneo (incluye interzonal) | 30 en el año: Apertura fechas 1–15, Clausura fechas 16–30 |
| Partidos | Todos contra todos en la zona + interzonales | Cada equipo juega una vez contra los otros 29, más una fecha de clásicos (los clásicos se juegan de local y de visitante en el año) |
| Tabla del Clausura | Arranca de cero | Arranca de cero (igual) |
| Playoffs | 8 por zona, cruces fijos 1A-8B, etc. | **Los 16 mejores de la tabla**, desde octavos, eliminación directa |
| Tabla anual | Suma la fase regular de los dos torneos | Igual |
| Descensos | 1 por promedios + 1 por tabla anual | "Se mantiene el sistema" ⚠️ suponemos 1 + 1 |
| Copas CONMEBOL y nacionales | — | "Se mantienen" ⚠️ suponemos los mismos cupos que en 2026 |
| VAR semiautomático | — | En todos los partidos desde el segundo semestre |

River votó en contra; proponía bajar la categoría a 20 equipos.

## Supuestos en el código (`src/rules/lpf.ts`, `seasonRules(2027)`)

- ⚠️ **Cuadro de octavos:** 1-16, 8-9, 4-13, 5-12 en una mitad y 2-15, 7-10, 3-14, 6-11 en la otra (así 1° y 2° solo se
  cruzan en la final). Ninguna nota dice cómo se arma: revisar.
- ⚠️ **Localía en los playoffs:** igual que en 2026 (partido único, de local el mejor ubicado; final en cancha neutral).
- ⚠️ **Los que están en zona de descenso no juegan los playoffs del Clausura** (art. 14.1.2 de 2026): suponemos que sigue.
- ⚠️ **Desempates en la tabla:** los mismos que en la fase de zonas de 2026.

## Fixture

- Sorteado el 22/12/2026: [AFA](https://www.afa.com.ar/es/posts/sorteo-de-la-liga-profesional-2027). Está en `data/fixtures/lpf-2027.json`.
- Apertura del 24/01 al 09/05 y Clausura del 04/07 al 07/11 (fase regular). Los clásicos van en la misma fecha en los dos torneos.
- Al 23/12 ESPN solo tiene el Apertura: el Clausura sale del archivo. Cuando ESPN lo cargue, manda ESPN
  (`src/adapters/officialFixture.ts`). Los días son los domingos de cada fecha; los horarios no están confirmados.

## Cuándo pasa la página a 2027

El script de datos (`scripts/ingest.ts`) toma como temporada actual la del año en curso **solo si ESPN ya tiene algún
partido**: pasa sola el 1/1/2027. Hasta entonces la temporada actual es 2026 y el fixture 2027 se ve en la sección Fixture. Las Copas y el Simulador
pasan antes a 2027: apenas se juega todo lo de 2026 (`src/engine/scope.ts`).

El torneo "que se está jugando" es el primero cuya final todavía no se jugó: si ESPN carga juntos el Apertura y el
Clausura, la página y el simulador siguen en el Apertura hasta que se juega su final.
