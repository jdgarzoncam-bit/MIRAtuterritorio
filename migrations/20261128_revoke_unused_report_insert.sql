-- Mínimo privilegio en reportes ciudadanos.
-- El cliente (mira-data.js → createCitizenReport) siempre envía el reporte con el rol anónimo
-- (anonymous:true), incluso si hay una sesión iniciada. El rol authenticated tenía INSERT concedido
-- pero ninguna política RLS lo permitía, es decir, un privilegio inútil y confuso.
REVOKE INSERT ON mira.reportes_ciudadanos FROM authenticated;
