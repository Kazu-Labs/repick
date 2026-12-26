import AppKit
import Carbon

func send(_ action: String) {
    print(action)
    fflush(stdout)
}

@MainActor
final class RepickMenu: NSObject {
    let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    let menu = NSMenu()
    var hotKey: EventHotKeyRef?
    var shortcut = false

    func start() {
        item.button?.title = "◀ Repick"
        item.menu = menu
        let keyID = EventHotKeyID(signature: 0x52504B52, id: 1)
        var eventType = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        let installed = InstallEventHandler(GetApplicationEventTarget(), { _, _, _ in
            send("open")
            return noErr
        }, 1, &eventType, nil, nil)
        if installed == noErr {
            shortcut = RegisterEventHotKey(UInt32(kVK_ANSI_R), UInt32(controlKey | optionKey),
                keyID, GetApplicationEventTarget(), 0, &hotKey) == noErr
        }
        DispatchQueue.global().async {
            while let line = readLine() {
                DispatchQueue.main.async { self.receive(line) }
            }
            DispatchQueue.main.async { NSApp.terminate(nil) }
        }
        send("ready")
    }

    func receive(_ line: String) {
        guard let data = try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any] else { return }
        if let link = data["open"] as? String {
            if let url = URL(string: link), url.scheme == "http", url.host == "127.0.0.1" { NSWorkspace.shared.open(url) }
            return
        }
        if let message = data["message"] as? String {
            let alert = NSAlert()
            alert.messageText = "Repick"
            alert.informativeText = message
            alert.runModal()
            return
        }
        guard let name = data["name"] as? String else { return }
        let active = data["recording"] as? Bool == true
        let prompt = data["prompt"] as? Bool == true
        let login = data["login"] as? Bool == true
        item.button?.title = active ? "● Repick" : "◀ Repick"
        item.button?.toolTip = name
        menu.removeAllItems()
        menu.addItem(withTitle: name + (active ? " · Recording" : " · Recording off"), action: nil, keyEquivalent: "")
        add(shortcut ? "Open history      ⌃⌥R" : "Open history (shortcut unavailable)", "open")
        add("Review last session undo…", "undo")
        menu.addItem(.separator())
        add("Save checkpoint", "checkpoint")
        add(prompt ? "Finish prompt" : "Start prompt", prompt ? "end" : "begin")
        add(active ? "Pause recording" : "Start background recording…", active ? "pause" : "start")
        if let projects = data["projects"] as? [[String:String]], !projects.isEmpty {
            menu.addItem(.separator())
            menu.addItem(withTitle: "Recent projects", action: nil, keyEquivalent: "")
            for p in projects {
                if let key = p["key"], let title = p["label"] { add(title, "recent:" + key) }
            }
        }
        menu.addItem(.separator())
        if data["canLogin"] as? Bool == true {
            add(login ? "Disable open at login" : "Open at login…", login ? "login-off" : "login-on")
        }
        add("Quit menu", "quit")
    }

    func add(_ title: String, _ command: String) {
        let entry = menu.addItem(withTitle: title, action: #selector(run(_:)), keyEquivalent: "")
        entry.target = self
        entry.representedObject = command
    }

    @objc func run(_ sender: NSMenuItem) {
        guard let command = sender.representedObject as? String else { return }
        if command == "quit" { NSApp.terminate(nil); return }
        if command == "start" || command == "login-on" {
            let alert = NSAlert()
            alert.messageText = sender.title
            alert.informativeText = command == "start"
                ? "Record eligible files until paused, even after quitting this menu. Check capture scope in Open history first."
                : "Start this menu for this project when you sign in. Saves the project and installation paths. Recording resumes if enabled in the dashboard."
            alert.addButton(withTitle: "Enable")
            alert.addButton(withTitle: "Cancel")
            if alert.runModal() != .alertFirstButtonReturn { return }
        }
        send(command)
    }
}

MainActor.assumeIsolated {
    let app = NSApplication.shared
    app.setActivationPolicy(.accessory)
    let controller = RepickMenu()
    controller.start()
    withExtendedLifetime(controller) { app.run() }
}
