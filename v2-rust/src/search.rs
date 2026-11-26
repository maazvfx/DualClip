use crate::model::Clip;

pub struct SearchEngine;

impl SearchEngine {
    /// Filter and sort clips based on query with pinned clips prioritized at top
    pub fn filter_clips<'a>(clips: &'a [Clip], query: &str) -> Vec<&'a Clip> {
        let mut results: Vec<&'a Clip> = clips
            .iter()
            .filter(|c| c.matches(query))
            .collect();

        // Sort: Pinned first, then by id descending (most recent first)
        results.sort_by(|a, b| {
            b.pinned
                .cmp(&a.pinned)
                .then_with(|| b.id.cmp(&a.id))
        });

        results
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_search_filtering_and_pin_priority() {
        let clips = vec![
            Clip::new_text(1, "First hello world".to_string(), "2026-11-26".to_string()),
            Clip {
                id: 2,
                text_content: "Pinned important note".to_string(),
                preview: "Pinned important note".to_string(),
                pinned: true,
                favorite: false,
                use_count: 5,
                created_at: "2026-11-26".to_string(),
                is_image: false,
                image_path: None,
            },
            Clip::new_text(3, "Second hello rust".to_string(), "2026-11-26".to_string()),
        ];

        // Search "hello"
        let matches = SearchEngine::filter_clips(&clips, "hello");
        assert_eq!(matches.len(), 2);
        assert_eq!(matches[0].id, 3); // most recent first
        assert_eq!(matches[1].id, 1);

        // Search empty (returns all, with pinned first)
        let all = SearchEngine::filter_clips(&clips, "");
        assert_eq!(all.len(), 3);
        assert_eq!(all[0].id, 2); // pinned at top
    }
}
