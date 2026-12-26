// Built locally with the Windows .NET Framework compiler. The parent owns all files and servers.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

public class Project {
    public string label { get; set; }
    public string key { get; set; }
}
public class State {
    public string name { get; set; }
    public bool recording { get; set; }
    public bool prompt { get; set; }
    public bool login { get; set; }
    public bool canLogin { get; set; }
    public Project[] projects { get; set; }
    public string message { get; set; }
    public string open { get; set; }
}

class RepickTray : Form {
    [DllImport("user32.dll")]
    static extern bool RegisterHotKey(IntPtr window, int id, uint modifiers, uint key);
    [DllImport("user32.dll")]
    static extern bool UnregisterHotKey(IntPtr window, int id);

    readonly NotifyIcon tray = new NotifyIcon();
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly StreamWriter output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
    bool shortcut;

    void Send(string action) {
        try { output.WriteLine(action); output.Flush(); }
        catch (IOException) { Application.ExitThread(); }
    }

    protected override void WndProc(ref Message message) {
        if (message.Msg == 0x0312 && message.WParam.ToInt32() == 1) Send("undo");
        base.WndProc(ref message);
    }

    void Add(ContextMenuStrip menu, string label, string command) {
        var item = menu.Items.Add(label.Replace("&", "&&"));
        item.Click += delegate {
            if (command == "quit") { Application.ExitThread(); return; }
            if (command == "login-on" || command == "start") {
                string text = command == "login-on"
                    ? "Start the menu for this project at sign-in? Saves project and installation paths. Recording resumes if enabled in the dashboard."
                    : "Record eligible files until paused, even after quitting the tray? Check capture scope in Open history first.";
                if (MessageBox.Show(text, "Repick", MessageBoxButtons.YesNo, MessageBoxIcon.Question,
                    MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
            }
            Send(command);
        };
    }

    void Receive(string line) {
        var state = json.Deserialize<State>(line);
        if (state.open != null) {
            var url = new Uri(state.open);
            if (url.Scheme == "http" && url.Host == "127.0.0.1") {
                try { Process.Start(new ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true }); }
                catch (System.ComponentModel.Win32Exception) { MessageBox.Show(url.AbsoluteUri, "Open in browser"); }
            }
            return;
        }
        if (state.message != null) {
            tray.ShowBalloonTip(3000, "Repick", state.message, ToolTipIcon.Info);
            return;
        }
        var menu = new ContextMenuStrip();
        string status = state.recording ? "Recording" : "Recording off";
        tray.Text = "Repick - " + status;
        menu.Items.Add(state.name.Replace("&", "&&") + " - " + status).Enabled = false;
        Add(menu, "Open history", "open");
        Add(menu, shortcut ? "Review last change...    Ctrl+Alt+R" : "Review last change (shortcut unavailable)", "undo");
        menu.Items.Add(new ToolStripSeparator());
        Add(menu, "Save checkpoint", "checkpoint");
        Add(menu, state.prompt ? "Finish prompt" : "Start prompt", state.prompt ? "end" : "begin");
        Add(menu, state.recording ? "Pause recording" : "Start background recording...", state.recording ? "pause" : "start");
        if (state.projects.Length > 0) {
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Recent projects").Enabled = false;
            foreach (var p in state.projects) Add(menu, p.label, "recent:" + p.key);
        }
        menu.Items.Add(new ToolStripSeparator());
        if (state.canLogin) Add(menu, state.login ? "Disable open at login" : "Open at login...", state.login ? "login-off" : "login-on");
        Add(menu, "Quit tray", "quit");
        var previous = tray.ContextMenuStrip;
        tray.ContextMenuStrip = menu;
        if (previous != null) previous.Dispose();
    }

    void Read() {
        using (var reader = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8)) {
            string line;
            while ((line = reader.ReadLine()) != null) BeginInvoke(new Action<string>(Receive), line);
            BeginInvoke(new Action(Application.ExitThread));
        }
    }

    [DllImport("user32.dll")]
    static extern bool DestroyIcon(IntPtr icon);
    static Icon MakeIcon() {
        using (var surface = new Bitmap(32,32))
        using (var g = Graphics.FromImage(surface)) {
            g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
            foreach (int x in new int[]{1,16})
                g.FillPolygon(Brushes.Tomato,new Point[]{new Point(x,16),new Point(x+14,4),new Point(x+14,28)});
            var handle = surface.GetHicon();
            try { return (Icon)Icon.FromHandle(handle).Clone(); }
            finally { DestroyIcon(handle); }
        }
    }

    void RunTray() {
        shortcut = RegisterHotKey(Handle, 1, 0x4003, (uint)Keys.R);
        using (tray)
        using (var icon = MakeIcon()) {
            tray.Icon = icon;
            tray.DoubleClick += delegate { Send("open"); };
            tray.Visible = true;
            var thread = new Thread(Read) { IsBackground = true };
            thread.Start();
            Send("ready");
            Application.Run();
            tray.Visible = false;
        }
        if (shortcut) UnregisterHotKey(Handle, 1);
    }

    [STAThread]
    static void Main() {
        Application.EnableVisualStyles();
        using (var window = new RepickTray()) window.RunTray();
    }
}
