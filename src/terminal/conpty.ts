/**
 * The pseudo console of Windows (ConPTY), which only a program can ask for:
 * this one is C#, which the PowerShell that every Windows has compiles and
 * runs (shell.ts), so the plugin carries no binary. The language is the C# 5
 * of Windows PowerShell.
 *
 * It starts the command line in ANPP_COMMAND with a console of ANPP_COLUMNS by
 * ANPP_ROWS, and writes what that shows to its output. Its input comes in
 * frames, a byte and a length of 4 bytes and so many bytes: 0 is typed into
 * the console, 1 is its new size (columns and rows, 2 bytes each). The end of
 * the input closes the console.
 */
export const CONPTY = `
using System;
using System.ComponentModel;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;

public static class NotepadConsole {
	[StructLayout(LayoutKind.Sequential)] struct Size { public short Columns, Rows; }
	[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Startup {
		public int Length; public string Reserved, Desktop, Title;
		public int X, Y, Width, Height, CountX, CountY, Fill, Flags;
		public short Show, Reserved2; public IntPtr Reserved3, Input, Output, Error;
		public IntPtr Attributes;
	}
	[StructLayout(LayoutKind.Sequential)] struct Started { public IntPtr Process, Thread; public int ProcessId, ThreadId; }

	[DllImport("kernel32", SetLastError = true)] static extern bool CreatePipe(out SafeFileHandle read, out SafeFileHandle write, IntPtr security, int size);
	[DllImport("kernel32")] static extern int CreatePseudoConsole(Size size, SafeFileHandle input, SafeFileHandle output, uint flags, out IntPtr console);
	[DllImport("kernel32")] static extern int ResizePseudoConsole(IntPtr console, Size size);
	[DllImport("kernel32")] static extern void ClosePseudoConsole(IntPtr console);
	[DllImport("kernel32", SetLastError = true)] static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);
	[DllImport("kernel32", SetLastError = true)] static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, IntPtr attribute, IntPtr value, IntPtr size, IntPtr previous, IntPtr returned);
	[DllImport("kernel32", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool CreateProcessW(string name, StringBuilder command, IntPtr process, IntPtr thread, bool inherit, uint flags, IntPtr environment, string folder, ref Startup startup, out Started started);
	[DllImport("kernel32", SetLastError = true)] static extern bool SetConsoleCtrlHandler(IntPtr handler, bool add);
	[DllImport("kernel32", SetLastError = true)] static extern uint WaitForSingleObject(IntPtr handle, uint time);
	[DllImport("kernel32", SetLastError = true)] static extern bool GetExitCodeProcess(IntPtr process, out int code);

	static IntPtr console;
	static readonly object closing = new object();
	static bool closed;

	static void Check(bool done) { if (!done) throw new Win32Exception(Marshal.GetLastWin32Error()); }

	static void Close() {
		lock (closing) { if (closed) return; closed = true; }
		ClosePseudoConsole(console);
	}

	static bool Fill(Stream from, byte[] bytes, int count) {
		for (int got = 0; got < count;) {
			int read = from.Read(bytes, got, count - got);
			if (read <= 0) return false;
			got += read;
		}
		return true;
	}

	static void Type(Stream from, Stream to) {
		try {
			byte[] head = new byte[5];
			while (Fill(from, head, 5)) {
				byte[] bytes = new byte[BitConverter.ToInt32(head, 1)];
				if (!Fill(from, bytes, bytes.Length)) break;
				if (head[0] == 0) { to.Write(bytes, 0, bytes.Length); to.Flush(); }
				else lock (closing) {
					Size size; size.Columns = BitConverter.ToInt16(bytes, 0); size.Rows = BitConverter.ToInt16(bytes, 2);
					if (!closed) ResizePseudoConsole(console, size);
				}
			}
		} catch (IOException) {}
		Close();
	}

	static void Show(Stream from, Stream to) {
		try {
			byte[] bytes = new byte[65536];
			for (int read; (read = from.Read(bytes, 0, bytes.Length)) > 0;) { to.Write(bytes, 0, read); to.Flush(); }
		} catch (IOException) {}
	}

	static string Take(string name) {
		string value = Environment.GetEnvironmentVariable(name);
		Environment.SetEnvironmentVariable(name, null);
		return value;
	}

	public static int Run() {
		Take("ANPP_CONSOLE");
		string command = Take("ANPP_COMMAND");
		Size size; size.Columns = short.Parse(Take("ANPP_COLUMNS")); size.Rows = short.Parse(Take("ANPP_ROWS"));
		SafeFileHandle inputRead, inputWrite, outputRead, outputWrite;
		Check(CreatePipe(out inputRead, out inputWrite, IntPtr.Zero, 0));
		Check(CreatePipe(out outputRead, out outputWrite, IntPtr.Zero, 0));
		Marshal.ThrowExceptionForHR(CreatePseudoConsole(size, inputRead, outputWrite, 0, out console));

		IntPtr length = IntPtr.Zero;
		InitializeProcThreadAttributeList(IntPtr.Zero, 1, 0, ref length);
		Startup startup = new Startup();
		startup.Length = Marshal.SizeOf(typeof(Startup));
		// No handles of its own: else the shell writes to the output of this program.
		startup.Flags = 0x100;
		startup.Attributes = Marshal.AllocHGlobal(length);
		Check(InitializeProcThreadAttributeList(startup.Attributes, 1, 0, ref length));
		Check(UpdateProcThreadAttribute(startup.Attributes, 0, (IntPtr)0x20016, console, (IntPtr)IntPtr.Size, IntPtr.Zero, IntPtr.Zero));
		// An app that was started in a group of its own ignores Ctrl+C, and
		// hands that down to all that it starts: here it ends.
		SetConsoleCtrlHandler(IntPtr.Zero, false);
		Started started;
		Check(CreateProcessW(null, new StringBuilder(command), IntPtr.Zero, IntPtr.Zero, false, 0x80000, IntPtr.Zero, null, ref startup, out started));
		inputRead.Close();
		outputWrite.Close();

		Stream output = Console.OpenStandardOutput();
		Thread show = new Thread(delegate() { Show(new FileStream(outputRead, FileAccess.Read, 1), output); });
		Thread type = new Thread(delegate() { Type(Console.OpenStandardInput(), new FileStream(inputWrite, FileAccess.Write, 1)); });
		show.IsBackground = type.IsBackground = true;
		show.Start();
		type.Start();

		WaitForSingleObject(started.Process, 0xFFFFFFFF);
		int code;
		GetExitCodeProcess(started.Process, out code);
		// What is still to be shown comes while the console closes.
		Close();
		show.Join(2000);
		return code;
	}
}
`;
