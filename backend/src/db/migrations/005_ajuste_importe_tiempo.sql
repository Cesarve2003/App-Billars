ALTER TABLE sesiones_juego
  ADD COLUMN tiempo_calculado_ajuste_centavos INTEGER,
  ADD COLUMN tiempo_aplicado_centavos INTEGER,
  ADD COLUMN tiempo_ajuste_diferencia_centavos INTEGER,
  ADD COLUMN tiempo_ajuste_motivo TEXT,
  ADD COLUMN tiempo_ajustado_por UUID REFERENCES usuarios(id),
  ADD COLUMN tiempo_ajustado_en TIMESTAMPTZ;

ALTER TABLE sesiones_juego
  ADD CONSTRAINT ajuste_importe_tiempo_completo CHECK (
    (tiempo_calculado_ajuste_centavos IS NULL
      AND tiempo_aplicado_centavos IS NULL
      AND tiempo_ajuste_diferencia_centavos IS NULL
      AND tiempo_ajuste_motivo IS NULL
      AND tiempo_ajustado_por IS NULL
      AND tiempo_ajustado_en IS NULL)
    OR
    (tiempo_calculado_ajuste_centavos BETWEEN 0 AND 1000000000
      AND tiempo_aplicado_centavos BETWEEN 0 AND 1000000000
      AND tiempo_ajuste_diferencia_centavos = tiempo_aplicado_centavos - tiempo_calculado_ajuste_centavos
      AND length(trim(tiempo_ajuste_motivo)) BETWEEN 3 AND 500
      AND tiempo_ajustado_por IS NOT NULL
      AND tiempo_ajustado_en IS NOT NULL)
  );
