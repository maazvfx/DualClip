using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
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
    private static readonly Font BadgeFont = new("Segoe UI", 8f, FontStyle.Regular);
    private static readonly Font HeaderFont = new("Segoe UI", 7.5f, FontStyle.Bold);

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
        int minWidth = (int)Math.Round(200 * scale);

        var menu = new ContextMenuStrip
        {
            ShowImageMargin = false,
            ShowCheckMargin = false,
            AutoSize = true,
            MinimumSize = new Size(minWidth, 0),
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
                menu.Items.Add(new ToolStripSeparator { Margin = new Padding(0, 2, 0, 2) });
                continue;
            }

            if (spec.IsHeader)
            {
                var header = new ToolStripMenuItem(spec.Label.ToUpperInvariant())
                {
                    Enabled = false,
                    Tag = spec,
                    ForeColor = SubColor,
                    Font = HeaderFont,
                    Padding = new Padding(10, 4, 10, 3),
                    Margin = new Padding(0, 0, 0, 2)
                };
                menu.Items.Add(header);
                continue;
            }

            var item = new ToolStripMenuItem(spec.Label)
            {
                Tag = spec,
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
        public DarkMenuRenderer() : base(new DarkColorTable()) { }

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
                    var badgeRect = new Rectangle(10, 0, e.Item.Width - 20, e.Item.Height);
                    Color badgeColor = spec.Active ? AccentColor : MutedColor;
                    TextRenderer.DrawText(e.Graphics, e.Text, BadgeFont, badgeRect, badgeColor,
                        TextFormatFlags.Right | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix);
                    return;
                }

                var labelRect = new Rectangle(10, 0, e.Item.Width - 52, e.Item.Height);
                Color labelColor = spec.Active ? AccentColor : TextColor;
                TextRenderer.DrawText(e.Graphics, e.Text, ItemFont, labelRect, labelColor,
                    TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix);
                return;
            }

            base.OnRenderItemText(e);
        }

        protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e)
        {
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
