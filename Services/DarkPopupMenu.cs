using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace DualClip.Services;

/// <summary>
/// Lightweight dark-themed native Windows popup menu styled to match
/// DualClip's compact HTML dropdown while floating outside the window.
/// </summary>
public static class DarkPopupMenu
{
    public sealed class MenuItemSpec
    {
        public string Id { get; set; } = "";
        public string Label { get; set; } = "";
        public string Badge { get; set; } = "";
        public bool Active { get; set; }
        public bool IsSeparator { get; set; }
        public bool IsHeader { get; set; }
        public bool IsSwitch { get; set; }
    }

    private static readonly Color BgColor = Color.FromArgb(0x1D, 0x1D, 0x1F);
    private static readonly Color BorderColor = Color.FromArgb(0x38, 0x38, 0x3A);
    private static readonly Color SubtleBorderColor = Color.FromArgb(0x2C, 0x2C, 0x2E);
    private static readonly Color HoverColor = Color.FromArgb(0x27, 0x27, 0x29);
    private static readonly Color ActiveBgColor = Color.FromArgb(0x2A, 0x2A, 0x2C);
    private static readonly Color TextColor = Color.FromArgb(0xFF, 0xFF, 0xFF);
    private static readonly Color MutedColor = Color.FromArgb(0xA1, 0xA1, 0xA6);
    private static readonly Color SubColor = Color.FromArgb(0x6E, 0x6E, 0x73);
    private static readonly Color AccentColor = Color.FromArgb(0x29, 0x97, 0xFF);

    private static readonly Font ItemFont = new("Segoe UI", 8.75f, FontStyle.Regular);
    private static readonly Font SwitchFont = new("Segoe UI Semibold", 8.75f, FontStyle.Regular);
    private static readonly Font BadgeFont = new("Segoe UI", 8f, FontStyle.Regular);
    private static readonly Font HeaderFont = new("Segoe UI Semibold", 7.5f, FontStyle.Bold);

    private static ContextMenuStrip? _activeMenu;

    [DllImport("dwmapi.dll", PreserveSig = true)]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

    private const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
    private const int DWMWCP_ROUND = 2;

    public static void Show(
        Control anchorControl,
        Point screenPoint,
        IReadOnlyList<MenuItemSpec> items,
        Action<string?> onClosed)
    {
        if (_activeMenu != null)
        {
            try { _activeMenu.Close(); } catch { }
            _activeMenu = null;
        }

        double scale = anchorControl.DeviceDpi / 96.0;
        int menuWidth = (int)Math.Round(200 * scale);
        int itemHeight = (int)Math.Round(24 * scale);
        int headerHeight = (int)Math.Round(21 * scale);
        int sepHeight = (int)Math.Round(7 * scale);

        var menu = new ContextMenuStrip
        {
            ShowImageMargin = false,
            ShowCheckMargin = false,
            AutoSize = true,
            MinimumSize = new Size(menuWidth, 0),
            MaximumSize = new Size(menuWidth, 900),
            DropShadowEnabled = true,
            BackColor = BgColor,
            ForeColor = TextColor,
            Padding = new Padding(0, 3, 0, 3),
            Font = ItemFont,
            Renderer = new DarkMenuRenderer(scale)
        };

        foreach (var spec in items)
        {
            if (spec.IsSeparator)
            {
                var sep = new ToolStripSeparator
                {
                    AutoSize = false,
                    Size = new Size(menuWidth, sepHeight),
                    Margin = Padding.Empty
                };
                menu.Items.Add(sep);
                continue;
            }

            if (spec.IsHeader)
            {
                var header = new ToolStripMenuItem(spec.Label.ToUpperInvariant())
                {
                    Enabled = false,
                    AutoSize = false,
                    Size = new Size(menuWidth, headerHeight),
                    Tag = spec,
                    ForeColor = SubColor,
                    Font = HeaderFont,
                    Margin = new Padding(0, 0, 0, 2)
                };
                menu.Items.Add(header);
                continue;
            }

            var item = new ToolStripMenuItem(spec.Label)
            {
                Tag = spec,
                AutoSize = false,
                Size = new Size(menuWidth, itemHeight),
                Margin = Padding.Empty,
                Font = spec.IsSwitch ? SwitchFont : ItemFont,
                ForeColor = spec.Active ? AccentColor : TextColor
            };
            menu.Items.Add(item);
        }

        menu.Opened += (_, _) =>
        {
            try
            {
                int pref = DWMWCP_ROUND;
                DwmSetWindowAttribute(menu.Handle, DWMWA_WINDOW_CORNER_PREFERENCE, ref pref, sizeof(int));
            }
            catch { }
        };

        string? pickedId = null;
        bool completed = false;

        void Finish()
        {
            if (completed) return;
            completed = true;
            if (ReferenceEquals(_activeMenu, menu)) _activeMenu = null;
            onClosed(pickedId);
            menu.BeginInvoke((Action)(() =>
            {
                try { menu.Dispose(); } catch { }
            }));
        }

        menu.ItemClicked += (_, e) =>
        {
            if (e.ClickedItem?.Tag is MenuItemSpec spec && !string.IsNullOrEmpty(spec.Id))
            {
                pickedId = spec.Id;
            }
        };

        menu.Closed += (_, _) => Finish();

        _activeMenu = menu;
        menu.Show(screenPoint, ToolStripDropDownDirection.BelowLeft);
    }

    private sealed class DarkMenuRenderer : ToolStripProfessionalRenderer
    {
        private readonly double _scale;

        public DarkMenuRenderer(double scale) : base(new DarkColorTable())
        {
            _scale = scale;
        }

        protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e)
        {
            using var brush = new SolidBrush(BgColor);
            e.Graphics.FillRectangle(brush, e.AffectedBounds);
        }

        protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e)
        {
            using var pen = new Pen(BorderColor, 1f);
            var r = new Rectangle(0, 0, e.AffectedBounds.Width - 1, e.AffectedBounds.Height - 1);
            e.Graphics.DrawRectangle(pen, r);
        }

        protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e)
        {
            if (e.Item is null) return;

            if (e.Item.Tag is MenuItemSpec spec && spec.IsHeader)
            {
                using var pen = new Pen(SubtleBorderColor, 1f);
                int y = e.Item.Height - 1;
                e.Graphics.DrawLine(pen, 0, y, e.Item.Width, y);
                return;
            }

            if (!e.Item.Enabled) return;

            var rect = new Rectangle(1, 0, e.Item.Width - 2, e.Item.Height);
            if (e.Item.Selected)
            {
                using var brush = new SolidBrush(HoverColor);
                e.Graphics.FillRectangle(brush, rect);
            }
            else if (e.Item.Tag is MenuItemSpec activeSpec && activeSpec.Active)
            {
                using var brush = new SolidBrush(ActiveBgColor);
                e.Graphics.FillRectangle(brush, rect);
            }
        }

        protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
        {
            if (e.Item is null) return;

            int padX = (int)Math.Round(10 * _scale);
            int w = e.Item.Width;
            int h = e.Item.Height;

            if (e.Item.Tag is MenuItemSpec spec)
            {
                if (spec.IsHeader)
                {
                    var rect = new Rectangle(padX, 0, w - padX * 2, h);
                    TextRenderer.DrawText(e.Graphics, e.Text, HeaderFont, rect, SubColor,
                        TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix);
                    return;
                }

                int rightReserve = (!string.IsNullOrEmpty(spec.Badge) || spec.IsSwitch)
                    ? (int)Math.Round(38 * _scale)
                    : padX;
                var labelRect = new Rectangle(padX, 0, w - padX - rightReserve, h);
                Color labelColor = spec.Active ? AccentColor : TextColor;
                Font labelFont = spec.IsSwitch ? SwitchFont : ItemFont;

                TextRenderer.DrawText(e.Graphics, spec.Label, labelFont, labelRect, labelColor,
                    TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix);

                if (!string.IsNullOrEmpty(spec.Badge))
                {
                    var badgeRect = new Rectangle(padX, 0, w - padX * 2, h);
                    Color badgeColor = spec.Active ? AccentColor : MutedColor;
                    TextRenderer.DrawText(e.Graphics, spec.Badge, BadgeFont, badgeRect, badgeColor,
                        TextFormatFlags.Right | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix);
                }
                else if (spec.IsSwitch)
                {
                    float cx = w - padX - (float)(4 * _scale);
                    float cy = h / 2f;
                    float dx = (float)(3 * _scale);
                    float dy = (float)(3.5 * _scale);
                    Color chevColor = e.Item.Selected ? TextColor : MutedColor;
                    using var pen = new Pen(chevColor, (float)(1.4 * _scale))
                    {
                        StartCap = LineCap.Round,
                        EndCap = LineCap.Round,
                        LineJoin = LineJoin.Round
                    };
                    var prevMode = e.Graphics.SmoothingMode;
                    e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
                    e.Graphics.DrawLines(pen, new[]
                    {
                        new PointF(cx - dx, cy - dy),
                        new PointF(cx, cy),
                        new PointF(cx - dx, cy + dy)
                    });
                    e.Graphics.SmoothingMode = prevMode;
                }

                return;
            }

            base.OnRenderItemText(e);
        }

        protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e)
        {
            if (e.Item is null) return;
            int y = e.Item.Height / 2;
            using var pen = new Pen(SubtleBorderColor, 1f);
            e.Graphics.DrawLine(pen, 0, y, e.Item.Width, y);
        }
    }

    private sealed class DarkColorTable : ProfessionalColorTable
    {
        public override Color MenuBorder => BorderColor;
        public override Color MenuItemBorder => HoverColor;
        public override Color MenuItemSelected => HoverColor;
        public override Color ToolStripDropDownBackground => BgColor;
        public override Color ImageMarginGradientBegin => BgColor;
        public override Color ImageMarginGradientMiddle => BgColor;
        public override Color ImageMarginGradientEnd => BgColor;
        public override Color SeparatorDark => SubtleBorderColor;
        public override Color SeparatorLight => SubtleBorderColor;
    }
}
