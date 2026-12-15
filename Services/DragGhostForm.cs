using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Windows.Forms;

namespace DualClip.Services;

/// <summary>
/// Lightweight, topmost, click-through, non-activating floating ghost card
/// shown next to the cursor while dragging clips outside DualClip via OLE DoDragDrop.
/// </summary>
internal sealed class DragGhostForm : Form
{
    private const int WS_EX_TOPMOST = 0x00000008;
    private const int WS_EX_TRANSPARENT = 0x00000020;
    private const int WS_EX_TOOLWINDOW = 0x00000080;
    private const int WS_EX_LAYERED = 0x00080000;
    private const int WS_EX_NOACTIVATE = 0x08000000;

    private readonly string _label;
    private readonly int _count;
    private readonly bool _isLight;
    private readonly Bitmap? _thumb;
    private readonly Font _font;
    private readonly Font _badgeFont;

    protected override bool ShowWithoutActivation => true;

    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            cp.ExStyle |= WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_TOPMOST;
            return cp;
        }
    }

    public DragGhostForm(string label, int count, string? imagePath, bool isLight)
    {
        _label = string.IsNullOrWhiteSpace(label) ? "Clip" : label.Trim();
        if (_label.Length > 48) _label = _label.Substring(0, 47) + "…";
        _count = count;
        _isLight = isLight;

        _font = new Font("Segoe UI", 9.5f, FontStyle.Regular, GraphicsUnit.Point);
        _badgeFont = new Font("Segoe UI", 8.5f, FontStyle.Bold, GraphicsUnit.Point);

        if (_count <= 1 && !string.IsNullOrEmpty(imagePath) && File.Exists(imagePath))
        {
            try
            {
                using var fs = new FileStream(imagePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
                using var src = Image.FromStream(fs, false, false);
                _thumb = new Bitmap(20, 20);
                using var g = Graphics.FromImage(_thumb);
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.DrawImage(src, 0, 0, 20, 20);
            }
            catch
            {
                _thumb?.Dispose();
                _thumb = null;
            }
        }

        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        Opacity = 0.88;
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer, true);
        DoubleBuffered = true;
        BackColor = _isLight ? Color.FromArgb(250, 250, 252) : Color.FromArgb(24, 27, 34);

        int textW = TextRenderer.MeasureText(_label, _font, new Size(210, 24), TextFormatFlags.SingleLine | TextFormatFlags.NoPadding).Width;
        int extraW = 20; // horizontal padding
        if (_count > 1)
        {
            string badgeText = $"{_count} clips";
            extraW += TextRenderer.MeasureText(badgeText, _badgeFont, new Size(90, 20), TextFormatFlags.SingleLine | TextFormatFlags.NoPadding).Width + 18;
        }
        else if (_thumb != null)
        {
            extraW += 26;
        }
        int width = Math.Clamp(textW + extraW, 72, 260);
        Size = new Size(width, 32);
    }

    public void FollowCursor()
    {
        try
        {
            if (IsDisposed) return;
            var pt = Cursor.Position;
            Location = new Point(pt.X + 14, pt.Y + 14);
        }
        catch { }
    }

    protected override void OnPaintBackground(PaintEventArgs e)
    {
        // Painted atomically inside OnPaint via OptimizedDoubleBuffer to prevent white erase flashes.
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.Clear(BackColor);
        g.SmoothingMode = SmoothingMode.AntiAlias;

        var rect = new Rectangle(0, 0, Width - 1, Height - 1);
        using (var borderPen = new Pen(_isLight ? Color.FromArgb(94, 106, 210) : Color.FromArgb(99, 102, 241), 1f))
        {
            g.DrawRectangle(borderPen, rect);
        }

        int x = 10;
        if (_count > 1)
        {
            string badgeText = $"{_count} clips";
            var badgeSize = TextRenderer.MeasureText(badgeText, _badgeFont, new Size(90, 20), TextFormatFlags.SingleLine | TextFormatFlags.NoPadding);
            var badgeRect = new Rectangle(x, (Height - 18) / 2, badgeSize.Width + 10, 18);
            using (var badgeBrush = new SolidBrush(Color.FromArgb(94, 106, 210)))
            {
                g.FillRectangle(badgeBrush, badgeRect);
            }
            TextRenderer.DrawText(g, badgeText, _badgeFont, badgeRect, Color.White, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
            x = badgeRect.Right + 7;
        }
        else if (_thumb != null)
        {
            g.DrawImage(_thumb, x, (Height - 20) / 2, 20, 20);
            x += 26;
        }

        var textRect = new Rectangle(x, 0, Math.Max(10, Width - x - 8), Height);
        Color textColor = _isLight ? Color.FromArgb(15, 23, 42) : Color.FromArgb(226, 228, 233);
        TextRenderer.DrawText(
            g,
            _label,
            _font,
            textRect,
            textColor,
            TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPadding);
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _thumb?.Dispose();
            _font.Dispose();
            _badgeFont.Dispose();
        }
        base.Dispose(disposing);
    }
}
