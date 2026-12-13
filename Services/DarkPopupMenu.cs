using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace DualClip.Services;

/// <summary>
/// Lightweight dark-themed native Windows popup menu styled to match
/// DualClip's compact HTML dropdown (.compact-menu-dropdown in
/// ui/css/layout-chrome.css) while floating outside the window.
/// Colors come from the default "linear" palette in
/// ui/css/base-variables.css: bg #1d1d1f, border #38383a, hover
/// #272729, active text #2997ff, muted badge #a1a1a6, sub header
/// #6e6e73, subtle lines #2c2c2e.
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
        // "Switch to ..." rows render the label in font-weight 500 with a
        // chevron on the right (.compact-menu-switch in the CSS).
        public bool IsSwitch { get; set; }
    }

    private static readonly Color BgColor = Color.FromArgb(0x1D, 0x1D, 0x1F);
    private static readonly Color BorderColor = Color.FromArgb(0x38, 0x38, 0x3A);
    private static readonly Color SubtleBorderColor = Color.FromArgb(0x2C, 0x2C, 0x2E);
    private static readonly Color HoverColor = Color.FromArgb(0x27, 0x27, 0x29);
    private static readonly Color TextColor = Color.FromArgb(0xFF, 0xFF, 0xFF);
    private static readonly Color MutedColor = Color.FromArgb(0xA1, 0xA1, 0xA6);
    private static readonly Color SubColor = Color.FromArgb(0x6E, 0x6E, 0x73);
    private static readonly Color AccentColor = Color.FromArgb(0x29, 0x97, 0xFF);

    // The CSS uses Inter at 11.5px/1.3 (rows) and 10px/600 uppercase with
    // 0.5px tracking (headers). Segoe UI at these point sizes lands closest.
    private static readonly Font ItemFont = new("Segoe UI", 8.75f, FontStyle.Regular);
    private static readonly Font SwitchFont = new("Segoe UI", 8.75f, FontStyle.Bold);
    private static readonly Font BadgeFont = new("Segoe UI", 8f, FontStyle.Regular);
    private static readonly Font HeaderFont = new("Segoe UI", 7f, FontStyle.Bold);

    private static ContextMenuStrip? _activeMenu;

    [DllImport("dwmapi.dll", PreserveSig = true)]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

    [DllImport("uxtheme.dll", CharSet = CharSet.Unicode, PreserveSig = true)]
    private static extern int SetWindowTheme(IntPtr hwnd, string? pszSubAppName, string? pszSubIdList);

    private const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
    private const int DWMWCP_ROUND = 2;

    // .compact-menu-dropdown is 200px wide (capped at 100vw - 20px) with a
    // 210px max-height and 3px vertical padding.
    private const int MenuWidthPx = 200;
    private const int MenuMaxHeightPx = 210;
    private const int CornerRadiusPx = 8;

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
        int minWidth = (int)Math.Round(MenuWidthPx * scale);
        int maxHeight = (int)Math.Round(MenuMaxHeightPx * scale);

        var menu = new ContextMenuStrip
        {
            ShowImageMargin = false,
            ShowCheckMargin = false,
            AutoSize = true,
            MinimumSize = new Size(minWidth, 0),
            MaximumSize = new Size(0, maxHeight),
            DropShadowEnabled = true,
            BackColor = BgColor,
            ForeColor = TextColor,
            Padding = new Padding(0, 3, 0, 3),
            Font = ItemFont,
            Renderer = new DarkMenuRenderer()
        };

        foreach (var spec in items)
        {
            if (spec.IsSeparator)
            {
                // .compact-menu-sep: 1px line with 3px above and below.
                menu.Items.Add(new ToolStripSeparator { Margin = new Padding(0, 3, 0, 3) });
                continue;
            }

            if (spec.IsHeader)
            {
                // Uppercase muted label, 10px horizontal padding, hairline
                // under it, 2px gap below (.compact-menu-header).
                var header = new ToolStripMenuItem(ToSpacedUpper(spec.Label))
                {
                    Enabled = false,
                    Tag = spec,
                    ForeColor = SubColor,
                    Font = HeaderFont,
                    Padding = new Padding(16, 3, 10, 3),
                    Margin = new Padding(0, 0, 0, 2)
                };
                menu.Items.Add(header);
                continue;
            }

            var item = new ToolStripMenuItem(spec.Label)
            {
                Tag = spec,
                // .compact-menu-item padding: 4px 10px.
                Padding = new Padding(10, 4, 10, 4),
                ForeColor = spec.Active ? AccentColor : TextColor
            };
            if (!string.IsNullOrEmpty(spec.Badge))
            {
                item.ShortcutKeyDisplayString = spec.Badge;
                item.ShowShortcutKeys = true;
            }
            menu.Items.Add(item);
        }

        menu.Opened += (_, _) =>
        {
            try
            {
                int pref = DWMWCP_ROUND;
                DwmSetWindowAttribute(menu.Handle, DWMWA_WINDOW_CORNER_PREFERENCE, ref pref, sizeof(int));
                // Flat rendering: empty theme name keeps the custom-drawn
                // colors; the renderer already overpaints everything, this
                // just removes the last themed leftovers on some Windows.
                SetWindowTheme(menu.Handle, "", "");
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

    // The CSS gets its letter-spacing from letter-spacing: 0.5px; GDI text
    // has no tracking, so a hair space between letters approximates it.
    private static string ToSpacedUpper(string label)
    {
        var upper = (label ?? "").ToUpperInvariant();
        return string.Join(" ", upper.ToCharArray());
    }

    private sealed class DarkMenuRenderer : ToolStripProfessionalRenderer
    {
        public DarkMenuRenderer() : base(new DarkColorTable()) { }

        protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e)
        {
            using var brush = new SolidBrush(BgColor);
            e.Graphics.FillRectangle(brush, e.AffectedBounds);
        }

        protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e)
        {
            // 1px #38383a frame with the dropdown's 8px corners, matching
            // border + border-radius (the DWM corner pref rounds the rest).
            using var pen = new Pen(BorderColor);
            using var path = RoundedRectPath(0, 0, e.AffectedBounds.Width - 1, e.AffectedBounds.Height - 1, CornerRadiusPx);
            e.Graphics.DrawPath(pen, path);
        }

        protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e)
        {
            if (e.Item.Tag is MenuItemSpec spec && spec.IsHeader)
            {
                using var pen = new Pen(SubtleBorderColor, 1f);
                int y = e.Item.Height - 1;
                e.Graphics.DrawLine(pen, 0, y, e.Item.Width, y);
                return;
            }

            if (!e.Item.Enabled) return;

            // Hover only (#272729), inset 1px like the CSS flush rows; the
            // active row keeps a transparent background and is told apart
            // by its #2997ff text, exactly as .active does in the CSS.
            if (e.Item.Selected)
            {
                var rect = new Rectangle(1, 0, e.Item.Width - 2, e.Item.Height);
                using var brush = new SolidBrush(HoverColor);
                e.Graphics.FillRectangle(brush, rect);
            }
        }

        protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
        {
            if (e.Item.Tag is MenuItemSpec spec)
            {
                if (spec.IsHeader)
                {
                    var rect = new Rectangle(10, 0, e.Item.Width - 20, e.Item.Height);
                    TextRenderer.DrawText(e.Graphics, e.Text, HeaderFont, rect, SubColor,
                        TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix);
                    return;
                }

                bool isBadge = !string.IsNullOrEmpty(spec.Badge) && e.Text == spec.Badge;
                if (isBadge)
                {
                    // .compact-menu-count: 10.5px muted text, accent when the
                    // row is active, pinned to the right after an 8px gap.
                    var badgeRect = new Rectangle(10, 0, e.Item.Width - 20, e.Item.Height);
                    Color badgeColor = spec.Active ? AccentColor : MutedColor;
                    TextRenderer.DrawText(e.Graphics, e.Text, BadgeFont, badgeRect, badgeColor,
                        TextFormatFlags.Right | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix);
                    return;
                }

                var labelRect = new Rectangle(10, 0, e.Item.Width - 20 - BadgeReserve(spec), e.Item.Height);
                Color labelColor = spec.Active ? AccentColor : TextColor;
                var font = spec.IsSwitch ? SwitchFont : ItemFont;
                TextRenderer.DrawText(e.Graphics, e.Text, font, labelRect, labelColor,
                    TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix);

                if (spec.IsSwitch)
                {
                    DrawChevron(e.Graphics, e.Item);
                }
                return;
            }

            base.OnRenderItemText(e);
        }

        // Leaves room for the right-aligned badge plus the 8px gap the CSS
        // puts between label and count.
        private static int BadgeReserve(MenuItemSpec spec)
        {
            if (string.IsNullOrEmpty(spec.Badge)) return 0;
            using var g = Graphics.FromHwnd(IntPtr.Zero);
            var size = TextRenderer.MeasureText(g, spec.Badge, BadgeFont);
            return size.Width + 8;
        }

        // The switch rows' right chevron (.compact-menu-go): an 11px muted
        // ">" that turns white on hover.
        private static void DrawChevron(Graphics g, ToolStripItem item)
        {
            Color color = item.Selected ? TextColor : MutedColor;
            using var pen = new Pen(color, 1.5f)
            {
                LineJoin = LineJoin.Round,
                StartCap = LineCap.Round,
                EndCap = LineCap.Round
            };
            int cx = item.Width - 10 - 4;
            int cy = item.Height / 2;
            int dx = 3, dy = 5;
            g.DrawLines(pen, new[]
            {
                new Point(cx - dx, cy - dy),
                new Point(cx + dx, cy),
                new Point(cx - dx, cy + dy)
            });
        }

        private static GraphicsPath RoundedRectPath(int x, int y, int width, int height, int radius)
        {
            var path = new GraphicsPath();
            if (radius <= 0 || width <= 2 * radius || height <= 2 * radius)
            {
                path.AddRectangle(new Rectangle(x, y, width, height));
                return path;
            }
            int d = radius * 2;
            path.AddArc(x, y, d, d, 180, 90);
            path.AddArc(x + width - d, y, d, d, 270, 90);
            path.AddArc(x + width - d, y + height - d, d, d, 0, 90);
            path.AddArc(x, y + height - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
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
