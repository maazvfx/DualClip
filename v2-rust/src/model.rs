use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Clip {
    pub id: i64,
    pub text_content: String,
    pub preview: String,
    pub pinned: bool,
    pub favorite: bool,
    pub use_count: i64,
    pub created_at: String,
    pub is_image: bool,
    pub image_path: Option<String>,
}

impl Clip {
    pub fn new_text(id: i64, text: String, created_at: String) -> Self {
        let preview = text.lines().next().unwrap_or("").trim().to_string();
        Self {
            id,
            text_content: text,
            preview,
            pinned: false,
            favorite: false,
            use_count: 0,
            created_at,
            is_image: false,
            image_path: None,
        }
    }

    pub fn new_image(id: i64, image_path: String, created_at: String) -> Self {
        Self {
            id,
            text_content: "[Image]".to_string(),
            preview: "[Image Clipboard]".to_string(),
            pinned: false,
            favorite: false,
            use_count: 0,
            created_at,
            is_image: true,
            image_path: Some(image_path),
        }
    }

    /// Fast substring search matching text_content or preview
    pub fn matches(&self, query: &str) -> bool {
        if query.is_empty() {
            return true;
        }
        let q = query.to_lowercase();
        self.text_content.to_lowercase().contains(&q) || self.preview.to_lowercase().contains(&q)
    }
}
