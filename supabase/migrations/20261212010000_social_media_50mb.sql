-- Phone cameras record large videos: posts and stories accept files up to 50 MB.
update storage.buckets set file_size_limit = 52428800 where id in ('post-media', 'coffee-stories');
