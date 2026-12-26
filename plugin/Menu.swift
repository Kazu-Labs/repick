import AppKit

// The parent process owns the loopback server. Quit closes this helper and the server.
@MainActor
final class RepickMenu: NSObject {
    let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    let args = CommandLine.arguments
    let menu = NSMenu()

    func start() {
        item.button?.title = "◀ Repick"
        item.button?.toolTip = args[2]
        menu.addItem(withTitle: args[2], action: nil, keyEquivalent: "")
        add("Open history", "open")
        menu.addItem(.separator())
        add("Save checkpoint", "checkpoint")
        add("Start prompt", "begin")
        add("Finish prompt", "end")
        menu.addItem(.separator())
        add("Start background recording", "start")
        add("Stop background recording", "stop")
        add("Recorder status", "status")
        menu.addItem(.separator())
        add("Quit menu", "quit")
        item.menu = menu
        print("ready")
        fflush(stdout)
    }

    func add(_ title: String, _ command: String) {
        let entry = menu.addItem(withTitle: title, action: #selector(run(_:)), keyEquivalent: "")
        entry.target = self
        entry.representedObject = command
    }

    @objc func run(_ sender: NSMenuItem) {
        guard let command = sender.representedObject as? String else { return }
        if command == "quit" { NSApp.terminate(nil); return }
        if command == "open" {
            if let url = URL(string: args[1]) { NSWorkspace.shared.open(url) }
            return
        }
        let alert = NSAlert()
        alert.messageText = sender.title
        if command == "start" {
            alert.informativeText = "Record eligible files until stopped, even after quitting this menu. Check capture scope in Open history first."
            alert.addButton(withTitle: "Start recording")
            alert.addButton(withTitle: "Cancel")
            if alert.runModal() != .alertFirstButtonReturn { return }
        }
        let child = Process()
        child.executableURL = URL(fileURLWithPath: args[3])
        let cli = ["start", "stop", "status"].contains(command) ? ["daemon",command] : [command]
        child.arguments = [args[4]] + cli
        let pipe = Pipe()
        child.standardOutput = pipe
        child.standardError = pipe
        do {
            try child.run()
            let data = pipe.fileHandleForReading.readDataToEndOfFile()
            child.waitUntilExit()
            let result = NSAlert()
            result.messageText = child.terminationStatus == 0 ? "Repick" : "Repick needs attention"
            result.informativeText = String(decoding: data, as: UTF8.self)
            result.runModal()
        } catch {
            NSAlert(error: error).runModal()
        }
    }
}
// Swift scripts execute on the main thread. Explicit isolation also supports
// Swift 5 language mode when type-checking this top-level entry point.
MainActor.assumeIsolated {
    let app = NSApplication.shared
    app.setActivationPolicy(.accessory)
    let controller = RepickMenu()
    controller.start()
    withExtendedLifetime(controller) { app.run() }
}
