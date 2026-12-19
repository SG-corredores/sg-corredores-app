-- La función de voz lee lo aprendido con su propio permiso: sin esto la llamada funciona, pero no lo usa.
grant select on public.sg10_agu_memory to service_role;
