using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;

namespace DualClipV2;

public sealed class CollectionPill : INotifyPropertyChanged
{
    private bool _isSelected;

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

    public event PropertyChangedEventHandler? PropertyChanged;
}

public partial class MainWindow : Window
{
    private const int WmClipboardUpdate = 0x031D;

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool AddClipboardFormatListener(IntPtr hwnd);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool RemoveClipboardFormatListener(IntPtr hwnd);

    private readonly List<string> _allClips = new();
    private readonly ObservableCollection<string> _visibleClips = new();
    private readonly ObservableCollection<CollectionPill> _collections = new();
    private HwndSource? _hwndSource;
    private bool _ignoreNextClipboardUpdate;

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

        string[] sampleClips =
        {
            "https://github.com/dotnet/wpf",
            "git commit -m \"Update layout\"",
            "team@dualclip.app",
            "dotnet build v2-wpf\\DualClipV2.csproj",
            "SELECT id, title, created_at FROM clips ORDER BY created_at DESC;",
            "Remember to review the new compact window design today",
            "npm run dev -- --port 8765",
            "background-color: #141518; border: 1px solid #2A2D34;",
            "Meeting notes: keep the UI clean, fast, and simple",
            "https://learn.microsoft.com/en-us/dotnet/desktop/wpf/",
            "C:\\Users\\Maaz\\Music\\DualClip\\v2-wpf",
            "Ctrl+Shift+V to open DualClip anytime"
        };

        foreach (string sample in sampleClips)
        {
            if (!_allClips.Contains(sample))
            {
                _allClips.Add(sample);
            }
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

            _allClips.Remove(text);
            _allClips.Insert(0, text);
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

        foreach (string clip in _allClips)
        {
            if (string.IsNullOrEmpty(query) || clip.Contains(query, StringComparison.OrdinalIgnoreCase))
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

    private void SearchBox_TextChanged(object sender, TextChangedEventArgs e)
    {
        SearchPlaceholder.Visibility = string.IsNullOrEmpty(SearchBox.Text)
            ? Visibility.Visible
            : Visibility.Collapsed;
        RefreshFilter();
    }

    private void ClipItem_Click(object sender, RoutedEventArgs e)
    {
        if (sender is Button { DataContext: string clip })
        {
            try
            {
                _ignoreNextClipboardUpdate = true;
                Clipboard.SetText(clip);
            }
            catch (COMException)
            {
                _ignoreNextClipboardUpdate = false;
            }
        }
    }

    private void CollectionPill_Click(object sender, RoutedEventArgs e)
    {
        if (sender is not Button { DataContext: CollectionPill clicked } || clicked.Name == "+ New")
            return;

        foreach (CollectionPill pill in _collections)
        {
            pill.IsSelected = ReferenceEquals(pill, clicked);
        }
    }

    private void CollectionsScroll_PreviewMouseWheel(object sender, MouseWheelEventArgs e)
    {
        CollectionsScroll.ScrollToHorizontalOffset(CollectionsScroll.HorizontalOffset - (e.Delta * 0.5));
        e.Handled = true;
    }
}
