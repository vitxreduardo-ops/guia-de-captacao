-- Apelido e tags nos espaços de armazenamento. O nome original (lido do disco) não muda;
-- o apelido aparece num balão ao lado e as tags separam, por exemplo, discos da Tatu e da CreativeHome.
alter table storage_locations
  add column if not exists nickname text,
  add column if not exists tags text[] not null default '{}';
