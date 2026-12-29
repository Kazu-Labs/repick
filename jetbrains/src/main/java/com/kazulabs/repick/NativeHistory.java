package com.kazulabs.repick;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import javax.swing.*;

final class NativeHistory {
    private final Path cli, root;
    private final String file;
    private final BooleanSupplier ready;
    private final Runnable refresh;

    NativeHistory(Path cli, Path root, Path file, BooleanSupplier ready, Runnable refresh) {
        this.cli = cli;
        this.root = root;
        if (!file.normalize().startsWith(root)) throw new IllegalArgumentException("Select a project file.");
        this.file = root.relativize(file).toString().replace(java.io.File.separatorChar, '/');
        this.ready = ready;
        this.refresh = refresh;
    }

    String run(String op, String... args) throws Exception {
        List<String> command = new ArrayList<>(List.of(cli.toString(), "editor", op, file));
        command.addAll(List.of(args));
        Process child = new ProcessBuilder(command).directory(root.toFile()).redirectErrorStream(true).start();
        child.getOutputStream().close();
        try (var stream = child.getInputStream()) {
            byte[] bytes = stream.readNBytes(1024 * 1024);
            if (bytes.length == 1024 * 1024) throw new IOException("Review large changes in project history.");
            String output = new String(bytes, StandardCharsets.UTF_8);
            if (child.waitFor() != 0) throw new IOException(output);
            return output;
        } finally {
            if (child.isAlive()) child.destroy();
        }
    }

    private void request(Consumer<String> done, String op, String... args) {
        if (!ready.getAsBoolean()) {
            message("Save the selected file before restoring.");
            return;
        }
        new SwingWorker<String, Void>() {
            protected String doInBackground() throws Exception { return NativeHistory.this.run(op, args); }
            protected void done() {
                try { done.accept(get()); }
                catch (Exception error) { message(error.getMessage()); }
            }
        }.execute();
    }

    private static void message(String text) {
        JTextArea area = new JTextArea(text);
        area.setEditable(false);
        JOptionPane.showMessageDialog(null, area, "Repick", JOptionPane.INFORMATION_MESSAGE);
    }

    void open() {
        request(list -> {
            if (list.isBlank()) { message("No different saved copy found."); return; }
            Object row = JOptionPane.showInputDialog(null, "Choose a checkpoint", "Repick · " + file,
                    JOptionPane.PLAIN_MESSAGE, null, list.lines().toArray(), null);
            if (row == null) return;
            String id = row.toString().split("\t", 2)[0];
            request(output -> {
                String[] preview = output.split("\\R", 2);
                if (preview.length != 2 || !preview[0].matches("[a-f0-9]{64}")) {
                    message("Could not load the review. Check your Repick version.");
                    return;
                }
                JTextArea text = new JTextArea(preview[1], 24, 78);
                text.setEditable(false);
                text.setCaretPosition(0);
                Object[] options = {"Cancel", "Restore file"};
                if (JOptionPane.showOptionDialog(null, new JScrollPane(text), "Repick · " + file,
                        JOptionPane.DEFAULT_OPTION, JOptionPane.PLAIN_MESSAGE, null, options, options[0]) == 1)
                    request(result -> { refresh.run(); message(result); }, "apply", id, preview[0]);
            }, "preview", id);
        }, "history");
    }
}
