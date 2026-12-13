using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;

namespace DualClipV2;

public sealed class ClipEntry : INotifyPropertyChanged
{
    private bool _isStarred;

    public required string Text { get; init; }

    public HashSet<string> Collections { get; } = new(StringComparer.OrdinalIgnoreCase);

    public bool IsStarred
    {
        get => _isStarred;
        set
        {
            if (_isStarred == value) return;
            _isStarred = value;
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(IsStarred)));
        }
    }

    public event PropertyChangedEventHandler? PropertyChanged;
}

public sealed class CollectionPill : INotifyPropertyChanged
{
    private bool _isSelected;
    private bool _isDropTarget;

    public required string Name { get; init; }

    public bool IsSelected
    {
        get => _isSelected;
        set
        {
            if (_isSelected == value) return;
            _isSelected = value;
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(IsSelected)));
        }
    }

    public bool IsDropTarget
    {
        get => _isDropTarget;
        set
        {
            if (_isDropTarget == value) return;
            _isDropTarget = value;
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(IsDropTarget)));
        }
    }

    public event PropertyChangedEventHandler? PropertyChanged;
}

public partial class MainWindow : Window
{
    private const int WmClipboardUpdate = 0x031D;

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool AddClipboardFormatListener(IntPtr hwnd);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool RemoveClipboardFormatListener(IntPtr hwnd);

    private readonly List<ClipEntry> _allClips = new();
    private readonly ObservableCollection<ClipEntry> _visibleClips = new();
    private readonly ObservableCollection<CollectionPill> _collections = new();
    private string _activeCollection = "All Clips";
    private HwndSource? _hwndSource;
    private bool _ignoreNextClipboardUpdate;
    private Point? _dragStartPoint;
    private ClipEntry? _dragCandidate;
    private double _targetVerticalOffset;
    private double _targetHorizontalOffset;
    private bool _isVerticalScrolling;
    private bool _isHorizontalScrolling;

    public MainWindow()
    {
        InitializeComponent();
        ClipsList.ItemsSource = _visibleClips;
        CollectionsList.ItemsSource = _collections;
        LoadInitialCollections();
        LoadInitialClips();
    }

    protected override void OnSourceInitialized(EventArgs e)
    {
        base.OnSourceInitialized(e);
        _hwndSource = PresentationSource.FromVisual(this) as HwndSource;
        if (_hwndSource != null)
        {
            _hwndSource.AddHook(WndProc);
            AddClipboardFormatListener(_hwndSource.Handle);
        }
    }

    protected override void OnClosed(EventArgs e)
    {
        if (_hwndSource != null)
        {
            RemoveClipboardFormatListener(_hwndSource.Handle);
            _hwndSource.RemoveHook(WndProc);
        }
        base.OnClosed(e);
    }

    private IntPtr WndProc(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam, ref bool handled)
    {
        if (msg == WmClipboardUpdate)
        {
            if (_ignoreNextClipboardUpdate)
            {
                _ignoreNextClipboardUpdate = false;
            }
            else
            {
                CaptureCurrentClipboard();
            }
        }
        return IntPtr.Zero;
    }

    private void LoadInitialCollections()
    {
        string[] names = { "All Clips", "Favorites", "Work", "Code", "Links", "Personal", "Prompts", "Notes", "+ New" };
        for (int i = 0; i < names.Length; i++)
        {
            _collections.Add(new CollectionPill { Name = names[i], IsSelected = i == 0 });
        }
    }

    private void LoadInitialClips()
    {
        CaptureCurrentClipboard();

        (string Text, bool Starred, string[] Collections)[] samples =
        {
            ("https://github.com/dotnet/wpf", true, new[] { "Links", "Code" }),
            ("git commit -m \"Update layout\"", false, new[] { "Code", "Work" }),
            ("team@dualclip.app", false, new[] { "Work" }),
            ("dotnet build v2-wpf\\DualClipV2.csproj", false, new[] { "Code" }),
            ("SELECT id, title, created_at FROM clips ORDER BY created_at DESC;", false, new[] { "Code" }),
            ("Remember to review the new compact window design today", true, new[] { "Work", "Notes" }),
            ("npm run dev -- --port 8765", false, new[] { "Code" }),
            ("background-color: #0e0e10; border: 1px solid #38383a;", false, new[] { "Code" }),
            ("Meeting notes: keep the UI clean, fast, and simple", false, new[] { "Notes", "Work" }),
            ("https://learn.microsoft.com/en-us/dotnet/desktop/wpf/", false, new[] { "Links" }),
            ("C:\\Users\\Maaz\\Music\\DualClip\\v2-wpf", false, new[] { "Work" }),
            ("Ctrl+Shift+V to open DualClip anytime", false, new[] { "Personal" })
        };

        foreach ((string text, bool starred, string[] cols) in samples)
        {
            if (_allClips.Any(c => c.Text == text))
                continue;

            var entry = new ClipEntry { Text = text, IsStarred = starred };
            foreach (string col in cols)
            {
                entry.Collections.Add(col);
            }
            _allClips.Add(entry);
        }

        RefreshFilter();
    }

    private void CaptureCurrentClipboard()
    {
        try
        {
            if (!Clipboard.ContainsText())
                return;

            string text = Clipboard.GetText().Trim();
            if (string.IsNullOrEmpty(text))
                return;

            ClipEntry? existing = _allClips.FirstOrDefault(c => c.Text == text);
            if (existing != null)
            {
                _allClips.Remove(existing);
                _allClips.Insert(0, existing);
            }
            else
            {
                _allClips.Insert(0, new ClipEntry { Text = text });
            }

            RefreshFilter();
        }
        catch (COMException)
        {
            // Clipboard may be briefly locked by another app.
        }
    }

    private void RefreshFilter()
    {
        string query = SearchBox.Text.Trim();
        _visibleClips.Clear();

        foreach (ClipEntry clip in _allClips)
        {
            bool matchesCollection = _activeCollection switch
            {
                "All Clips" => true,
                "Favorites" => clip.IsStarred,
                _ => clip.Collections.Contains(_activeCollection)
            };

            if (!matchesCollection)
                continue;

            if (string.IsNullOrEmpty(query) || clip.Text.Contains(query, StringComparison.OrdinalIgnoreCase))
            {
                _visibleClips.Add(clip);
            }
        }
    }

    private void TopBar_MouseLeftButtonDown(object sender, MouseButtonEventArgs e)
    {
        if (e.ButtonState == MouseButtonState.Pressed)
        {
            DragMove();
        }
    }

    private void CloseButton_Click(object sender, RoutedEventArgs e)
    {
        Close();
    }

    private void BurgerButton_Click(object sender, RoutedEventArgs e)
    {
        if (BurgerButton.ContextMenu is ContextMenu menu)
        {
            menu.PlacementTarget = BurgerButton;
            menu.Placement = System.Windows.Controls.Primitives.PlacementMode.Bottom;
            menu.IsOpen = !menu.IsOpen;
        }
    }

    private void SearchBox_TextChanged(object sender, TextChangedEventArgs e)
    {
        SearchPlaceholder.Visibility = string.IsNullOrEmpty(SearchBox.Text)
            ? Visibility.Visible
            : Visibility.Collapsed;
        RefreshFilter();
    }

    private void StarButton_Click(object sender, RoutedEventArgs e)
    {
        if (sender is Button { DataContext: ClipEntry clip })
        {
            clip.IsStarred = !clip.IsStarred;
            if (_activeCollection == "Favorites")
            {
                RefreshFilter();
            }
            e.Handled = true;
        }
    }

    private void ClipRow_PreviewMouseLeftButtonDown(object sender, MouseButtonEventArgs e)
    {
        if (IsInsideButton(e.OriginalSource as DependencyObject))
        {
            _dragStartPoint = null;
            _dragCandidate = null;
            return;
        }

        if (sender is Border { DataContext: ClipEntry clip })
        {
            _dragStartPoint = e.GetPosition(this);
            _dragCandidate = clip;
        }
    }

    private void ClipRow_PreviewMouseMove(object sender, MouseEventArgs e)
    {
        if (e.LeftButton != MouseButtonState.Pressed || _dragStartPoint == null || _dragCandidate == null)
            return;

        Vector diff = e.GetPosition(this) - _dragStartPoint.Value;
        if (Math.Abs(diff.X) > SystemParameters.MinimumHorizontalDragDistance ||
            Math.Abs(diff.Y) > SystemParameters.MinimumVerticalDragDistance)
        {
            ClipEntry clip = _dragCandidate;
            _dragStartPoint = null;
            _dragCandidate = null;
            DragDrop.DoDragDrop((DependencyObject)sender, new DataObject(typeof(ClipEntry), clip), DragDropEffects.Copy);
        }
    }

    private void ClipRow_MouseLeftButtonUp(object sender, MouseButtonEventArgs e)
    {
        if (_dragCandidate == null)
            return;

        ClipEntry clip = _dragCandidate;
        _dragStartPoint = null;
        _dragCandidate = null;

        try
        {
            _ignoreNextClipboardUpdate = true;
            Clipboard.SetText(clip.Text);
        }
        catch (COMException)
        {
            _ignoreNextClipboardUpdate = false;
        }
    }

    private static bool IsInsideButton(DependencyObject? source)
    {
        while (source != null)
        {
            if (source is Button)
                return true;
            source = VisualTreeHelper.GetParent(source);
        }
        return false;
    }

    private void CollectionPill_Click(object sender, RoutedEventArgs e)
    {
        if (sender is not Button { DataContext: CollectionPill clicked } || clicked.Name == "+ New")
            return;

        _activeCollection = clicked.Name;
        foreach (CollectionPill pill in _collections)
        {
            pill.IsSelected = ReferenceEquals(pill, clicked);
        }
        RefreshFilter();
    }

    private void CollectionPill_DragEnter(object sender, DragEventArgs e)
    {
        if (!e.Data.GetDataPresent(typeof(ClipEntry)) ||
            sender is not Button { DataContext: CollectionPill pill } ||
            pill.Name is "All Clips" or "+ New")
        {
            e.Effects = DragDropEffects.None;
            return;
        }

        pill.IsDropTarget = true;
        e.Effects = DragDropEffects.Copy;
        e.Handled = true;
    }

    private void CollectionPill_DragLeave(object sender, DragEventArgs e)
    {
        if (sender is Button { DataContext: CollectionPill pill })
        {
            pill.IsDropTarget = false;
        }
    }

    private void CollectionPill_Drop(object sender, DragEventArgs e)
    {
        if (sender is not Button { DataContext: CollectionPill pill })
            return;

        pill.IsDropTarget = false;
        if (pill.Name is "All Clips" or "+ New")
            return;

        if (e.Data.GetData(typeof(ClipEntry)) is not ClipEntry clip)
            return;

        if (pill.Name == "Favorites")
        {
            clip.IsStarred = true;
        }
        else
        {
            clip.Collections.Add(pill.Name);
        }

        RefreshFilter();
        e.Handled = true;
    }

    private void ClipsScroll_PreviewMouseWheel(object sender, MouseWheelEventArgs e)
    {
        if (!_isVerticalScrolling)
            _targetVerticalOffset = ClipsScroll.VerticalOffset;

        _targetVerticalOffset = Math.Clamp(
            _targetVerticalOffset - (e.Delta * 0.45),
            0,
            ClipsScroll.ScrollableHeight);

        bool wasActive = _isVerticalScrolling || _isHorizontalScrolling;
        _isVerticalScrolling = true;
        if (!wasActive)
            CompositionTarget.Rendering += OnSmoothScrollRendering;

        e.Handled = true;
    }

    private void CollectionsScroll_PreviewMouseWheel(object sender, MouseWheelEventArgs e)
    {
        if (!_isHorizontalScrolling)
            _targetHorizontalOffset = CollectionsScroll.HorizontalOffset;

        _targetHorizontalOffset = Math.Clamp(
            _targetHorizontalOffset - (e.Delta * 0.55),
            0,
            CollectionsScroll.ScrollableWidth);

        bool wasActive = _isVerticalScrolling || _isHorizontalScrolling;
        _isHorizontalScrolling = true;
        if (!wasActive)
            CompositionTarget.Rendering += OnSmoothScrollRendering;

        e.Handled = true;
    }

    private void OnSmoothScrollRendering(object? sender, EventArgs e)
    {
        if (_isVerticalScrolling)
        {
            double next = EaseOffset(ClipsScroll.VerticalOffset, _targetVerticalOffset, out bool done);
            ClipsScroll.ScrollToVerticalOffset(next);
            if (done) _isVerticalScrolling = false;
        }

        if (_isHorizontalScrolling)
        {
            double next = EaseOffset(CollectionsScroll.HorizontalOffset, _targetHorizontalOffset, out bool done);
            CollectionsScroll.ScrollToHorizontalOffset(next);
            if (done) _isHorizontalScrolling = false;
        }

        if (!_isVerticalScrolling && !_isHorizontalScrolling)
        {
            CompositionTarget.Rendering -= OnSmoothScrollRendering;
        }
    }

    private static double EaseOffset(double current, double target, out bool done)
    {
        double diff = target - current;
        if (Math.Abs(diff) < 0.5)
        {
            done = true;
            return target;
        }
        done = false;
        return current + (diff * 0.22);
    }
}
