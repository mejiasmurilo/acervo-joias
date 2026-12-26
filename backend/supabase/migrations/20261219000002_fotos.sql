-- =====================================================================
-- Etapa 3 — Fotografias das joias (Supabase Storage)
-- Bucket público para leitura: as fotos não têm dados administrativos, e a URL pública
-- dispensa gerar links assinados a cada carregamento do catálogo. Os nomes dos arquivos
-- contêm o id interno do modelo (UUID), então não dá para adivinhá-los.
-- Só o Administrador envia fotos. Nenhum perfil apaga: trocar a foto grava um arquivo novo
-- e o anterior fica guardado.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 5242880, array['image/webp', 'image/jpeg', 'image/png']);

create policy fotos_leitura on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (select public.meu_papel()) is not null);

create policy fotos_admin_envia on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (select public.meu_papel()) = 'administrador');
