using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

[assembly: AssemblyTitle("Orion")]
[assembly: AssemblyProduct("Orion")]
[assembly: AssemblyVersion("1.2.0.0")]

internal static class Launcher
{
    // The path and browser profile determine the storage used for local files.
    private static readonly string Home = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Orion", "Planner");
    private static readonly string Page = Path.Combine(Home, "Orion.html");

    private static string Browser()
    {
        foreach (string path in new string[] { @"Microsoft\Edge\Application\msedge.exe", @"Google\Chrome\Application\chrome.exe" })
        foreach (string root in new string[] { "ProgramFiles(x86)", "ProgramW6432", "ProgramFiles", "LOCALAPPDATA" })
        {
            string baseDir = Environment.GetEnvironmentVariable(root);
            if (String.IsNullOrEmpty(baseDir)) continue;
            string exe = Path.Combine(baseDir, path);
            if (File.Exists(exe)) return exe;
        }
        return null;
    }

    private static void Shortcut(string exe)
    {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell", true));
        string folder = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
        dynamic link = shell.CreateShortcut(Path.Combine(folder, "Orion.lnk"));
        link.TargetPath = exe;
        link.IconLocation = exe + ",0";
        link.Description = "Orion semester planner";
        link.WorkingDirectory = Home;
        link.Save();
    }

    [STAThread]
    private static int Main(string[] args)
    {
        bool test = args.Length == 1 && args[0] == "--verify";
        try
        {
            Assembly app = Assembly.GetExecutingAssembly();
            using (Stream input = app.GetManifestResourceStream("Orion.html"))
            {
                if (input == null || input.Length < 10000) throw new IOException("Missing offline page.");
                if (test) return 0;
                Directory.CreateDirectory(Home);
                if (!File.Exists(Page) || File.GetLastWriteTimeUtc(Page) < File.GetLastWriteTimeUtc(app.Location)
                    || new FileInfo(Page).Length != input.Length || Array.IndexOf(args, "--install") >= 0)
                {
                    string temp = Path.Combine(Home, Path.GetRandomFileName());
                    try
                    {
                        using (FileStream output = File.Open(temp, FileMode.CreateNew)) input.CopyTo(output);
                        if (File.Exists(Page)) File.Replace(temp, Page, null);
                        else File.Move(temp, Page);
                    }
                    finally { if (File.Exists(temp)) File.Delete(temp); }
                }
            }
            if (Array.IndexOf(args, "--install") >= 0)
            {
                try { Shortcut(app.Location); }
                catch (Exception) { MessageBox.Show("Open Orion.exe in " + Home + " if the Start menu shortcut is unavailable.", "Orion"); }
            }
            string browser = Browser();
            if (browser == null) Process.Start(Page);
            else Process.Start(new ProcessStartInfo(browser, "--app=\"" + new Uri(Page).AbsoluteUri + "\"") { UseShellExecute = false });
            return 0;
        }
        catch (Exception e)
        {
            if (!test) MessageBox.Show(e.Message + "\nOpen Orion.html directly from the extracted folder.", "Orion");
            return 1;
        }
    }
}
