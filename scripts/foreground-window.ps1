# 前台窗口探测：持续输出当前前台窗口的“窗口类名<TAB>进程ID”。
# 主进程据此判断是否有“其它软件的窗口”处于前台（桌面/任务栏/本程序自身不计入），
# 供右键菜单“窗口存在时隐藏”使用。
# -ParentPid 用于在主程序退出（含被强杀）后自动结束本进程，避免残留。
param(
    [int]$ParentPid = 0
)

Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;

public static class EcsForegroundWindow
{
    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
}
'@

while ($true) {
    if ($ParentPid -gt 0) {
        $parent = Get-Process -Id $ParentPid -ErrorAction SilentlyContinue
        if (-not $parent) { break }
    }

    $handle = [EcsForegroundWindow]::GetForegroundWindow()
    $className = New-Object System.Text.StringBuilder 256
    [void][EcsForegroundWindow]::GetClassName($handle, $className, 256)
    $processId = 0
    [void][EcsForegroundWindow]::GetWindowThreadProcessId($handle, [ref]$processId)

    [Console]::Out.WriteLine("$($className.ToString())`t$processId")
    [Console]::Out.Flush()

    Start-Sleep -Milliseconds 600
}
