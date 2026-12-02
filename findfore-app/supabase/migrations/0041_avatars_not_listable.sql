-- PlusFore: golfer photos can still be shown by their link (the bucket stays public, which is what
-- serves them), but nobody can list the bucket any more, which would have handed out every
-- golfer's id. Golfers can still see, replace and remove the files in their own folder.

drop policy if exists "avatars are public" on storage.objects;
drop policy if exists "golfers see their own photo files" on storage.objects;
create policy "golfers see their own photo files" on storage.objects
  for select to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
