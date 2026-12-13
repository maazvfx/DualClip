using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

namespace DualClip.Services;

/// <summary>
/// Lightweight dark-themed native Windows popup menu so menus can float
/// outside the 300x240 WebView2 window without clipping.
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
    private static readonly Color HoverColor = Color.FromArgb(0x27, 0x27, 0x29);
    private static readonly Color TextColor = Color.FromArgb(0xFF, 0xFF, 0xFF);
    private static readonly Color MutedColor = Color.FromArgb(0xA1, 0xA1, 0xA6);
    private static readonly Color SubColor = Color.FromArgb(0x6E, 0x6E, 0x73);
    private static readonly Color AccentColor = Color.FromArgb(0x29, 0x97, 0xFF);

    private static ContextMenuStrip? _activeMenu;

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

        var menu = new ContextMenuStrip
        {
            ShowImageMargin = false,
            ShowCheckMargin = false,
            AutoSize = true,
            DropShadowEnabled = true,
            BackColor = BgColor,
            ForeColor = TextColor,
            Padding = new Padding(4),
            Font = new Font("Segoe UI", 9.5f, FontStyle.Regular),
            Renderer = new DarkMenuRenderer()
        };

        foreach (var spec in items)
        {
            if (spec.IsSeparator)
            {
                menu.Items.Add(new ToolStripSeparator());
                continue;
            }

            if (spec.IsHeader)
            {
                var header = new ToolStripMenuItem(spec.Label)
                {
                    Enabled = false,
                    ForeColor = SubColor,
                    Font = new Font("Segoe UI", 8f, FontStyle.Bold),
                    Padding = new Padding(6, 4, 6, 2)
                };
                menu.Items.Add(header);
                continue;
            }

            var item = new ToolStripMenuItem(spec.Label)
            {
                Tag = spec,
                Padding = new Padding(8, 5, 8, 5),
                ForeColor = spec.Active ? AccentColor : TextColor
            };
            if (!string.IsNullOrEmpty(spec.Badge))
            {
                item.ShortcutKeyDisplayString = spec.Badge;
                item.ShowShortcutKeys = true;
            }
            menu.Items.Add(item);
        }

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
        menu.Show(screenPoint, ToolStripDropDownDirection.BelowRight);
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
            if (!e.Item.Enabled) return;

            var rect = new Rectangle(2, 1, e.Item.Width - 4, e.Item.Height - 2);
            if (e.Item.Selected)
            {
                using var brush = new SolidBrush(HoverColor);
                e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
                FillRoundedRect(e.Graphics, brush, rect, 4);
            }
        }

        protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
        {
            if (e.Item.Tag is MenuItemSpec spec)
            {
                if (e.Text == spec.Badge)
                {
                    e.TextColor = spec.Active ? AccentColor : MutedColor;
                }
                else
                {
                    e.TextColor = spec.Active ? AccentColor : TextColor;
                }
            }
            else if (!e.Item.Enabled)
            {
                e.TextColor = SubColor;
            }
            else
            {
                e.TextColor = TextColor;
            }

            base.OnRenderItemText(e);
        }

        protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e)
        {
            int y = e.Item.Height / 2;
            using var pen = new Pen(BorderColor, 1f);
            e.Graphics.DrawLine(pen, 8, y, e.Item.Width - 8, y);
        }

        private static void FillRoundedRect(Graphics g, Brush brush, Rectangle bounds, int radius)
        {
            int d = radius * 2;
            using var path = new GraphicsPath();
            path.AddArc(bounds.X, bounds.Y, d, d, 180, 90);
            path.AddArc(bounds.Right - d, bounds.Y, d, d, 270, 90);
            path.AddArc(bounds.Right - d, bounds.Bottom - d, d, d, 0, 90);
            path.AddArc(bounds.X, bounds.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            g.FillPath(brush, path);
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
        public override Color SeparatorDark => BorderColor;
        public override Color SeparatorLight => BorderColor;
    }
}
