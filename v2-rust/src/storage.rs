use crate::model::Clip;
use std::fs::{File, OpenOptions};
use std::io::{BufReader, BufWriter};
use std::path::PathBuf;

pub struct StorageManager {
    pub base_dir: PathBuf,
    pub file_path: PathBuf,
}

impl StorageManager {
    pub fn new(storage_dir: PathBuf) -> Self {
        std::fs::create_dir_all(&storage_dir).ok();
        let file_path = storage_dir.join("history.json");
        Self {
            base_dir: storage_dir,
            file_path,
        }
    }

    /// Load all clips from disk
    pub fn load_clips(&self) -> Vec<Clip> {
        if !self.file_path.exists() {
            return Vec::new();
        }

        match File::open(&self.file_path) {
            Ok(file) => {
                let reader = BufReader::new(file);
                serde_json::from_reader(reader).unwrap_or_default()
            }
            Err(_) => Vec::new(),
        }
    }

    /// Save all clips to disk
    pub fn save_clips(&self, clips: &[Clip]) -> Result<(), String> {
        let file = OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .open(&self.file_path)
            .map_err(|e| e.to_string())?;

        let writer = BufWriter::new(file);
        serde_json::to_writer_pretty(writer, clips).map_err(|e| e.to_string())
    }
}
