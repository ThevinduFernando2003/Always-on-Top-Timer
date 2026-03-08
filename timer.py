import tkinter as tk
from tkinter import messagebox
import time
import platform

try: 
    import winsound
except ImportError:
    winsound = None

class AlwaysOnTopTimer:
    def __init__(self, root):
        self.root = root
        self.root.title("Countdown Timer")
        self.root.geometry("280x250")
        self.root.attributes("-topmost", True)

        self.time_left = 0
        self.running = False
        self.is_dark_mode = True

        # FIXED: Restored the missing button and accent colors
        self.themes = {
            "dark": {"bg": "#1e1e1e", "fg": "#ffffff", "btn_bg": "#333333", "btn_fg": "#ffffff", "accent": "#007acc"},
            "light": {"bg": "#f3f3f3", "fg": "#000000", "btn_bg": "#e1e1e1", "btn_fg": "#000000", "accent": "#005a9e"}
        }

        self.build_ui()
        self.apply_theme()
        self.update_real_time_clock()

    def build_ui(self):
        self.clock_label = tk.Label(self.root, font=("Segoe UI", 10, "italic"))
        self.clock_label.pack(pady=(10,0))

        self.input_frame = tk.Frame(self.root)
        self.input_frame.pack(pady=10)

        # Time Variables
        self.h_var = tk.StringVar(value = "00")
        self.m_var = tk.StringVar(value = "05")
        self.s_var = tk.StringVar(value = "00")

        # 1. Hours Entry
        entry_font = ("Segoe UI", 12)
        self.h_entry = tk.Entry(self.input_frame, textvariable=self.h_var, width=3, justify="center", font=entry_font)
        self.h_entry.pack(side=tk.LEFT, padx=2)
        self.colon1 = tk.Label(self.input_frame, text=":", font=entry_font)
        self.colon1.pack(side=tk.LEFT)
        
        # 2. Minutes Entry
        self.m_entry = tk.Entry(self.input_frame, textvariable=self.m_var, width=3, justify="center", font=entry_font)
        self.m_entry.pack(side=tk.LEFT, padx=2)
        self.colon2 = tk.Label(self.input_frame, text=":", font=entry_font)
        self.colon2.pack(side=tk.LEFT)
        
        # 3. Seconds Entry
        self.s_entry = tk.Entry(self.input_frame, textvariable=self.s_var, width=3, justify="center", font=entry_font)
        self.s_entry.pack(side=tk.LEFT, padx=2)

        # Main Countdown Display
        self.time_label = tk.Label(self.root, text="00:05:00", font=("Segoe UI", 28, "bold"))
        self.time_label.pack(pady=5)

        # Buttons Frame
        self.btn_frame = tk.Frame(self.root)
        self.btn_frame.pack()

        # Customized Buttons
        self.start_btn = tk.Button(self.btn_frame, text="Start", command=self.start_timer, width=8, relief="flat", cursor="hand2", font=("Segoe UI", 10, "bold"))
        self.start_btn.pack(side=tk.LEFT, padx=5)
        
        self.stop_btn = tk.Button(self.btn_frame, text="Stop", command=self.stop_timer, width=8, relief="flat", cursor="hand2", font=("Segoe UI", 10, "bold"))
        self.stop_btn.pack(side=tk.LEFT, padx=5)

        # Theme Toggle Button
        self.theme_btn = tk.Button(self.root, text="💡 Toggle Theme", command=self.toggle_theme, relief="flat", cursor="hand2", font=("Segoe UI", 8))
        self.theme_btn.pack(side=tk.BOTTOM, pady=10)

    def apply_theme(self):
        theme = self.themes["dark"] if self.is_dark_mode else self.themes["light"]
        
        # Apply colors to root and frames
        self.root.config(bg=theme["bg"])
        self.input_frame.config(bg=theme["bg"])
        self.btn_frame.config(bg=theme["bg"])

        # Apply colors to labels
        for label in [self.clock_label, self.colon1, self.colon2, self.time_label]:
            label.config(bg=theme["bg"], fg=theme["fg"])

        # Apply colors to entries
        for entry in [self.h_entry, self.m_entry, self.s_entry]:
            entry.config(bg=theme["btn_bg"], fg=theme["fg"], insertbackground=theme["fg"], relief="flat")

        # Apply colors to buttons
        self.start_btn.config(bg=theme["accent"], fg="#ffffff", activebackground="#005a9e", activeforeground="#ffffff")
        self.stop_btn.config(bg=theme["btn_bg"], fg=theme["btn_fg"], activebackground="#555555", activeforeground="#ffffff")
        self.theme_btn.config(bg=theme["bg"], fg=theme["fg"], activebackground=theme["btn_bg"], activeforeground=theme["fg"])

    def toggle_theme(self):
        self.is_dark_mode = not self.is_dark_mode
        self.apply_theme()

    def update_real_time_clock(self):
        current_time = time.strftime('%I:%M:%S %p')
        self.clock_label.config(text=f"Current Time: {current_time}")
        self.root.after(1000, self.update_real_time_clock)

    def play_alarm(self):
        if platform.system() == "Windows" and winsound:
            winsound.Beep(1000, 1500)
        else:
            print('\a')

    def start_timer(self):
        if not self.running:
            try:
                h = int(self.h_var.get())
                m = int(self.m_var.get())
                s = int(self.s_var.get())
                self.time_left = h * 3600 + m * 60 + s
                self.running = True
                self.update_timer()
            except ValueError:
                messagebox.showerror("Invalid Input", "Please enter valid time values.")

    def stop_timer(self):
        self.running = False

    def update_timer(self):
        if self.running and self.time_left > 0:
            mins, secs = divmod(self.time_left, 60)
            hours, mins = divmod(mins, 60)

            time_string = f"{hours:02d}:{mins:02d}:{secs:02d}"
            self.time_label.config(text=time_string)

            self.time_left -= 1
            self.root.after(1000, self.update_timer)
        
        elif self.time_left <= 0 and self.running:
            self.running = False
            self.time_label.config(text="00:00:00")

            self.root.lift()
            self.play_alarm()
            messagebox.showinfo("Timer", "Time's up!")

if __name__ == "__main__":
    root = tk.Tk()
    app = AlwaysOnTopTimer(root)
    root.mainloop()