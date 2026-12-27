package com.kazulabs.repick;

import com.intellij.openapi.actionSystem.AnAction;
import com.intellij.openapi.actionSystem.AnActionEvent;
import com.intellij.openapi.project.Project;
import java.nio.file.Path;
import javax.swing.JFileChooser;
import javax.swing.JOptionPane;

public abstract class RepickAction extends AnAction {
    private static Path cli;
    private final String action;

    RepickAction(String action) { this.action = action; }
    public static final class Open extends RepickAction { public Open() { super("open"); } }
    public static final class Quick extends RepickAction { public Quick() { super("quick"); } }
    public static final class Recover extends RepickAction { public Recover() { super("recover"); } }

    @Override public void actionPerformed(AnActionEvent event) {
        Project project = event.getProject();
        if (project == null || project.getBasePath() == null) return;
        try {
            Path root = Path.of(project.getBasePath());
            if (cli == null) {
                JFileChooser dialog = new JFileChooser();
                dialog.setDialogTitle("Select your installed Repick 0.10 executable");
                if (dialog.showOpenDialog(null) != JFileChooser.APPROVE_OPTION) return;
                cli = dialog.getSelectedFile().toPath();
            }
            if (JOptionPane.showConfirmDialog(null,
                "Run " + cli + " on this trusted project?\n" + root +
                "\nHistory can include saved, untracked files. Automatic recording may resume.",
                "Repick", JOptionPane.OK_CANCEL_OPTION) != JOptionPane.OK_OPTION) return;
            new ProcessBuilder(Launcher.command(cli, root, action))
                .redirectOutput(ProcessBuilder.Redirect.DISCARD)
                .redirectError(ProcessBuilder.Redirect.DISCARD)
                .start().getOutputStream().close();
        } catch (Exception error) {
            cli = null;
            JOptionPane.showMessageDialog(null, error.getMessage(), "Repick", JOptionPane.ERROR_MESSAGE);
        }
    }
}
