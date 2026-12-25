//! Stopping an encoder that was asked to stop, and nothing else.

use std::io;

use tokio::process::{Child, Command};

/// One encoder and whatever it started.
///
/// On Windows the encoder is put in a job object of its own. Stopping the job
/// ends exactly its members, by handle, so a reused process number can never
/// point at someone else's program.
pub(crate) struct ProcessTree {
    #[cfg(unix)]
    process_id: Option<u32>,
    #[cfg(windows)]
    job: job::Job,
}

#[derive(Debug)]
pub(crate) enum StartError {
    /// The program itself could not be started.
    Failed(io::Error),
    /// Windows gave no job to hold it in, so it was ended before its first step.
    #[cfg(windows)]
    Uncontrolled(io::Error),
}

impl ProcessTree {
    /// Start an encoder as the head of a tree of its own.
    ///
    /// On Windows it is created asleep and wakes only after it has joined its
    /// job, so nothing it starts can be outside. Without a job it never wakes.
    pub(crate) fn start(command: &mut Command) -> Result<(Child, Self), StartError> {
        #[cfg(unix)]
        {
            let child = command
                .process_group(0)
                .spawn()
                .map_err(StartError::Failed)?;
            let process_id = child.id();
            Ok((child, Self { process_id }))
        }
        #[cfg(windows)]
        Self::start_held_by(command, job::Job::holding)
    }

    #[cfg(windows)]
    fn start_held_by(
        command: &mut Command,
        hold: impl FnOnce(std::os::windows::io::RawHandle) -> io::Result<job::Job>,
    ) -> Result<(Child, Self), StartError> {
        use windows_sys::Win32::System::Threading::{
            CREATE_NEW_PROCESS_GROUP, CREATE_NO_WINDOW, CREATE_SUSPENDED,
        };
        command.creation_flags(CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW | CREATE_SUSPENDED);
        let mut child = command.spawn().map_err(StartError::Failed)?;
        let held = child
            .raw_handle()
            .ok_or_else(|| io::Error::other("the encoder has no handle"))
            .and_then(hold)
            .map_err(StartError::Uncontrolled)
            .and_then(|job| {
                child
                    .id()
                    .ok_or_else(|| io::Error::other("the encoder has no number"))
                    .and_then(wake)
                    .map_err(StartError::Failed)
                    .map(|()| Self { job })
            });
        match held {
            Ok(tree) => Ok((child, tree)),
            Err(error) => {
                // Asleep it has written nothing, and nobody else would ever end it.
                let _ = child.start_kill();
                Err(error)
            }
        }
    }

    /// End whatever the encoder left behind after it ended by itself.
    ///
    /// Elsewhere than on Windows its number may belong to someone else by then.
    /// The group is known to be alive only while a member still holds a pipe.
    pub(crate) fn sweep(&self, pipe_held: bool) {
        #[cfg(windows)]
        {
            let _ = pipe_held;
            self.job.stop();
        }
        #[cfg(unix)]
        if pipe_held {
            self.signal(libc::SIGKILL);
        }
    }

    #[cfg(unix)]
    fn signal(&self, signal: libc::c_int) {
        let Some(process_id) = self.process_id.and_then(|value| i32::try_from(value).ok()) else {
            return;
        };
        // SAFETY: the child was launched as a new process group whose id is its positive process id.
        let _ = unsafe { libc::kill(-process_id, signal) };
    }

    /// End the tree. The caller still waits for the encoder itself, so its files
    /// are closed before anything is removed.
    pub(crate) fn stop(&self, force: bool) {
        #[cfg(windows)]
        {
            let _ = force;
            self.job.stop();
        }
        #[cfg(unix)]
        self.signal(if force { libc::SIGKILL } else { libc::SIGTERM });
    }
}

/// Let a process that was created asleep begin.
#[cfg(windows)]
fn wake(process_id: u32) -> io::Result<()> {
    use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};

    use windows_sys::Win32::{
        Foundation::INVALID_HANDLE_VALUE,
        System::{
            Diagnostics::ToolHelp::{
                CreateToolhelp32Snapshot, TH32CS_SNAPTHREAD, THREADENTRY32, Thread32First,
                Thread32Next,
            },
            Threading::{OpenThread, ResumeThread, THREAD_SUSPEND_RESUME},
        },
    };

    // SAFETY: no pointers are passed; the result is checked below.
    let handle = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0) };
    if handle == INVALID_HANDLE_VALUE {
        return Err(io::Error::last_os_error());
    }
    // SAFETY: the handle was just created and nobody else owns it.
    let threads = unsafe { OwnedHandle::from_raw_handle(handle) };
    let mut entry = THREADENTRY32 {
        dwSize: u32::try_from(size_of::<THREADENTRY32>()).map_err(io::Error::other)?,
        ..Default::default()
    };
    let mut woken = false;
    // SAFETY: the snapshot is open and `entry` states its own size.
    let mut found = unsafe { Thread32First(threads.as_raw_handle(), &raw mut entry) } != 0;
    while found {
        if entry.th32OwnerProcessID == process_id {
            // SAFETY: no pointers are passed; a null result is checked below.
            let thread = unsafe { OpenThread(THREAD_SUSPEND_RESUME, 0, entry.th32ThreadID) };
            if thread.is_null() {
                return Err(io::Error::last_os_error());
            }
            // SAFETY: the handle was just opened and nobody else owns it.
            let thread = unsafe { OwnedHandle::from_raw_handle(thread) };
            // SAFETY: the thread handle is open and may resume.
            let was_asleep = unsafe { ResumeThread(thread.as_raw_handle()) };
            if was_asleep == u32::MAX {
                return Err(io::Error::last_os_error());
            }
            woken |= was_asleep > 0;
        }
        // SAFETY: as above.
        found = unsafe { Thread32Next(threads.as_raw_handle(), &raw mut entry) } != 0;
    }
    if woken {
        Ok(())
    } else {
        Err(io::Error::other("the encoder could not be started"))
    }
}

#[cfg(windows)]
mod job {
    use std::{
        io,
        os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle, RawHandle},
        ptr,
    };

    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
        JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JobObjectExtendedLimitInformation,
        SetInformationJobObject, TerminateJobObject,
    };

    /// Closing it ends its members, so an encoder cannot outlive Morflo either.
    pub(super) struct Job(OwnedHandle);

    impl Job {
        pub(super) fn holding(process: RawHandle) -> io::Result<Self> {
            // SAFETY: both arguments may be null; the result is checked below.
            let handle = unsafe { CreateJobObjectW(ptr::null(), ptr::null()) };
            if handle.is_null() {
                return Err(io::Error::last_os_error());
            }
            // SAFETY: the handle was just created and nobody else owns it.
            let job = Self(unsafe { OwnedHandle::from_raw_handle(handle) });
            let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
            limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let size = u32::try_from(size_of_val(&limits)).map_err(io::Error::other)?;
            // SAFETY: the pointer and size describe `limits`, which outlives the call.
            let limited = unsafe {
                SetInformationJobObject(
                    job.0.as_raw_handle(),
                    JobObjectExtendedLimitInformation,
                    ptr::from_ref(&limits).cast(),
                    size,
                )
            };
            // SAFETY: both handles are open; the child still owns `process`.
            if limited == 0
                || unsafe { AssignProcessToJobObject(job.0.as_raw_handle(), process) } == 0
            {
                return Err(io::Error::last_os_error());
            }
            Ok(job)
        }

        pub(super) fn stop(&self) {
            // SAFETY: the job handle is open for as long as `self`.
            let _ = unsafe { TerminateJobObject(self.0.as_raw_handle(), 1) };
        }

        #[cfg(test)]
        pub(super) fn members(&self) -> u32 {
            use windows_sys::Win32::System::JobObjects::{
                JOBOBJECT_BASIC_ACCOUNTING_INFORMATION, JobObjectBasicAccountingInformation,
                QueryInformationJobObject,
            };
            let mut facts = JOBOBJECT_BASIC_ACCOUNTING_INFORMATION::default();
            // SAFETY: the pointer and size describe `facts`, which outlives the call.
            let read = unsafe {
                QueryInformationJobObject(
                    self.0.as_raw_handle(),
                    JobObjectBasicAccountingInformation,
                    ptr::from_mut(&mut facts).cast(),
                    u32::try_from(size_of_val(&facts)).unwrap(),
                    ptr::null_mut(),
                )
            };
            assert_ne!(read, 0, "read the job");
            facts.ActiveProcesses
        }
    }
}

#[cfg(all(test, windows))]
mod tests {
    use std::{
        process::Stdio,
        time::{Duration, Instant},
    };

    use tokio::time::timeout;

    use super::*;

    const LIMIT: Duration = Duration::from_secs(10);

    /// A program that starts another one and waits for it, as a stand-in encoder.
    fn encoder() -> Command {
        let mut command = crate::engine_process::engine_command(std::path::Path::new("cmd.exe"));
        command
            .args([
                "/D",
                "/C",
                r"%SystemRoot%\System32\ping.exe -n 60 127.0.0.1 & exit",
            ])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .kill_on_drop(true);
        command
    }

    fn start() -> (Child, ProcessTree) {
        ProcessTree::start(&mut encoder()).expect("start a stand-in encoder")
    }

    /// The stand-in, what it starts, and the console host Windows adds by itself.
    const EVERYONE: u32 = 3;

    async fn until_members(tree: &ProcessTree, count: u32) {
        let started = Instant::now();
        while tree.job.members() != count {
            let now = tree.job.members();
            assert!(started.elapsed() < LIMIT, "had {now} members, not {count}");
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    }

    #[tokio::test]
    async fn stops_the_encoder_and_its_children_but_no_one_else() {
        let (mut wanted, tree) = start();
        let (mut neighbour, other) = start();
        until_members(&tree, EVERYONE).await;
        until_members(&other, EVERYONE).await;

        tree.stop(false);
        let status = timeout(LIMIT, wanted.wait())
            .await
            .expect("it ends")
            .unwrap();
        assert!(!status.success());
        until_members(&tree, 0).await;

        assert!(neighbour.try_wait().unwrap().is_none());
        assert_eq!(other.job.members(), EVERYONE);
        other.stop(false);
        timeout(LIMIT, neighbour.wait())
            .await
            .expect("it ends")
            .unwrap();
    }

    #[tokio::test]
    async fn nothing_starts_before_the_job_holds_the_encoder() {
        // However slow the joining is, the encoder has not run a single step.
        let (mut child, tree) = ProcessTree::start_held_by(&mut encoder(), |process| {
            std::thread::sleep(Duration::from_millis(600));
            job::Job::holding(process)
        })
        .expect("start a stand-in encoder");
        until_members(&tree, EVERYONE).await;
        tree.stop(false);
        timeout(LIMIT, child.wait())
            .await
            .expect("it ends")
            .unwrap();
        until_members(&tree, 0).await;
    }

    #[tokio::test]
    async fn without_a_job_the_encoder_never_takes_a_step() {
        use std::os::windows::io::{AsRawHandle, BorrowedHandle};

        use windows_sys::Win32::{
            Foundation::WAIT_OBJECT_0, System::Threading::WaitForSingleObject,
        };

        let directory = tempfile::tempdir().expect("temporary test directory");
        let mut command = crate::engine_process::engine_command(std::path::Path::new("cmd.exe"));
        // Not ended when dropped, so that only `start` can have ended it.
        command
            .args(["/D", "/C", "echo ran> step.txt"])
            .current_dir(directory.path())
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        let mut encoder = None;
        let result = ProcessTree::start_held_by(&mut command, |process| {
            // SAFETY: the child keeps this handle open during the call.
            let process = unsafe { BorrowedHandle::borrow_raw(process) };
            encoder = Some(process.try_clone_to_owned().expect("keep an eye on it"));
            Err(io::Error::from_raw_os_error(5))
        });
        assert!(matches!(result, Err(StartError::Uncontrolled(_))));
        let encoder = encoder.expect("it was created");
        // SAFETY: the handle is open for as long as `encoder`.
        let ended = unsafe { WaitForSingleObject(encoder.as_raw_handle(), 5_000) };
        assert_eq!(ended, WAIT_OBJECT_0, "it is still there");
        assert!(!directory.path().join("step.txt").exists());
    }
}
