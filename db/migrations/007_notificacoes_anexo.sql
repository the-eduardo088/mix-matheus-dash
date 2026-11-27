-- Notificação de anexo alterado — vale para qualquer mídia, não só PDF.
--
-- O check antigo só aceitava 'pdf_editado'. Trocar imagem, vídeo, áudio ou
-- documento pelo editor de conteúdo não avisava o admin de nada; agora avisa.
-- 'pdf_editado' fica mantido para o histórico já gravado.

alter table notificacoes drop constraint if exists notificacoes_tipo_check;

alter table notificacoes
  add constraint notificacoes_tipo_check
  check (tipo in ('pdf_editado', 'anexo_alterado'));
