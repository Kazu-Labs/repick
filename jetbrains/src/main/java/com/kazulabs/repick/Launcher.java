package com.kazulabs.repick;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

final class Launcher {
    static List<String> command(Path cli, Path root, String action) {
        if (!cli.isAbsolute() || !Files.isRegularFile(cli) || !Files.isExecutable(cli))
            throw new IllegalArgumentException("Choose an installed Repick executable.");
        if (!root.isAbsolute() || !Files.isDirectory(root))
            throw new IllegalArgumentException("Open a local project folder.");
        if (!List.of("open", "quick", "recover").contains(action))
            throw new IllegalArgumentException("Unknown Repick action.");
        return List.of(cli.toString(), "desktop", root.toString(), action);
    }
}
