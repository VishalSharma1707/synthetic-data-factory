package com.amnex.sarjan.sdf.storage;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.util.FileSystemUtils;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;

/** Keeps files in one private folder. Keys are made by us from ids, never from raw uploaded file names. */
@Component
public class FileStorage {

    private final Path root;

    FileStorage(@Value("${sdf.storage-dir}") Path root) {
        this.root = root.toAbsolutePath().normalize();
    }

    public void save(String key, InputStream content) throws IOException {
        var target = resolve(key);
        Files.createDirectories(target.getParent());
        Files.copy(content, target);
    }

    /** For formats that need random access, such as zip. */
    public Path path(String key) {
        return resolve(key);
    }

    public InputStream open(String key) throws IOException {
        return Files.newInputStream(resolve(key));
    }

    public void deleteFolder(String key) throws IOException {
        FileSystemUtils.deleteRecursively(resolve(key));
    }

    private Path resolve(String key) {
        var path = root.resolve(key).normalize();
        if (!path.startsWith(root) || path.equals(root)) throw new IllegalArgumentException("Invalid storage key");
        return path;
    }
}
