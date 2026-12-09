-- Data de criação da pasta (a mais antiga entre os discos onde ela existe), lida pelo app do Mac.
-- A das subpastas vai dentro do jsonb `subfolders`, sem coluna.
alter table storage_items add column if not exists folder_created_at timestamptz;
