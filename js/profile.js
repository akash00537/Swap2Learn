import { escapeHtml, get, getAuthToken, put, post } from './api.js';
import { requireAuth, initNavbar } from './auth.js';


// =====================================================
// PROFILE DATA FILL
// =====================================================

function fill(d) {
  const defaultAvatar = '/uploads/profile/default-avatar.svg';

  const set = (id, value) => {
    const element = document.getElementById(id);

    if (element) {
      element.value = value ?? '';
    }
  };


  const txt = (id, value) => {
    const element = document.getElementById(id);

    if (element) {
      element.textContent = value ?? '';
    }
  };


  // ---------------------------------------------
  // PROFILE HEADER
  // ---------------------------------------------

  txt(
    'profile-display-name',
    d.full_name || d.username
  );


  txt(
    'profile-username',
    '@' + d.username
  );


  txt(
    'profile-email',
    d.email
  );


  txt(
    'profile-rating',
    `Rating: ${d.avg_rating || 0} â˜…`
  );


  // Member since
  if (d.created_at) {

    const date = new Date(d.created_at);

    txt(
      'profile-member-since',
      `Member since: ${date.toLocaleDateString()}`
    );

  } else {

    txt(
      'profile-member-since',
      ''
    );

  }


  // ---------------------------------------------
  // PROFILE PHOTO
  // ---------------------------------------------

  const avatar =
    document.getElementById('profile-avatar');


  if (avatar) {
    avatar.onerror = () => {
      avatar.onerror = null;
      avatar.src = defaultAvatar;
    };
    avatar.src = d.profile_picture
      ? `${d.profile_picture}?t=${Date.now()}`
      : defaultAvatar;
  }


  // ---------------------------------------------
  // VIEW PROFILE
  // ---------------------------------------------

  txt(
    'profile-bio',
    d.bio || 'No bio added yet.'
  );


  txt(
    'profile-university',
    d.university || 'Not set'
  );


  txt(
    'profile-department',
    d.department || 'Not set'
  );


  txt(
    'profile-semester',
    d.semester
      ? `Semester ${d.semester}`
      : 'Not set'
  );


  // ---------------------------------------------
  // EDIT PROFILE
  // ---------------------------------------------

  set(
    'edit-full-name',
    d.full_name
  );


  set(
    'edit-bio',
    d.bio
  );


  set(
    'edit-university',
    d.university
  );


  set(
    'edit-department',
    d.department
  );


  set(
    'edit-semester',
    d.semester
  );


  // ---------------------------------------------
  // OFFERED SKILLS
  // ---------------------------------------------

  const list =
    (id, arr, key) => {

      const element =
        document.getElementById(id);


      if (!element) {
        return;
      }


      if (arr?.length) {

        element.innerHTML =
          arr
            .map(
              skill => {
                const evidence = key === 'proficiency_level'
                  ? (skill.evidence || []).map(item =>
                      `<a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.type)} evidence (unverified)</a>`
                    ).join(' Â· ')
                  : '';
                const selfReported = key === 'proficiency_level'
                  ? '<small class="skill-trust-label">Self-reported</small>'
                  : '';
                return `<div class="skill-item">
                  <b>${escapeHtml(skill.name)}</b> â€” ${escapeHtml(skill[key])} ${selfReported}
                  ${evidence ? `<div class="skill-evidence-links">${evidence}</div>` : ''}
                </div>`;
              }
            )
            .join('');

      } else {

        element.innerHTML =
          '<p class="empty-state">None added yet.</p>';

      }

    };


  list(
    'offered-skills-list',
    d.offered,
    'proficiency_level'
  );


  list(
    'wanted-skills-list',
    d.wanted,
    'desired_level'
  );


  // ---------------------------------------------
  // AVAILABILITY
  // ---------------------------------------------

  const availability =
    document.getElementById('availability-list');


  if (availability) {

    if (d.availability?.length) {

      availability.innerHTML =
        d.availability
          .map(
            item =>
              `<div>
                ${item.day_type}
                ${
                  item.start_time
                    ? ` â€” ${item.start_time} to ${item.end_time}`
                    : ''
                }
              </div>`
          )
          .join('');

    } else {

      availability.innerHTML =
        '<p class="empty-state">No availability set.</p>';

    }

  }

}


// =====================================================
// PROFILE INITIALIZATION
// =====================================================

async function init() {

  if (!requireAuth()) {
    return;
  }


  initNavbar();


  try {

    // Get current profile
    const d =
      await get('/users/me');


    fill(d);


    // =================================================
    // EDIT PROFILE
    // =================================================

    document
      .getElementById('profile-edit-form')
      ?.addEventListener(
        'submit',
        async (event) => {

          event.preventDefault();


          try {

            await put(
              '/users/me',
              {

                full_name:
                  document.getElementById(
                    'edit-full-name'
                  ).value,

                bio:
                  document.getElementById(
                    'edit-bio'
                  ).value,

                university:
                  document.getElementById(
                    'edit-university'
                  ).value,

                department:
                  document.getElementById(
                    'edit-department'
                  ).value,

                semester:
                  document.getElementById(
                    'edit-semester'
                  ).value || null

              }
            );


            // Reload profile
            fill(
              await get('/users/me')
            );


            alert(
              'Profile updated successfully.'
            );


          } catch (error) {

            showError(
              'profile-error',
              error.message
            );

          }

        }
      );


    // =================================================
    // OFFERED SKILL
    // =================================================

    document
      .getElementById('offered-skill-form')
      ?.addEventListener(
        'submit',
        async (event) => {

          event.preventDefault();


          try {

            await post(
              '/skills/offer',
              {

                name:
                  document.getElementById(
                    'offered-skill-name'
                  ).value,

                proficiency_level:
                  document.getElementById(
                    'offered-level'
                  ).value,

                description:
                  document.getElementById(
                    'offered-description'
                  )?.value || '',

                evidence_type:
                  document.getElementById('offered-evidence-type')?.value || null,

                evidence_url:
                  document.getElementById('offered-evidence-url')?.value.trim() || null

              }
            );


            fill(
              await get('/users/me')
            );


            event.target.reset();


          } catch (error) {

            showError(
              'offered-error',
              error.message
            );

          }

        }
      );


    // =================================================
    // WANTED SKILL
    // =================================================

    document
      .getElementById('wanted-skill-form')
      ?.addEventListener(
        'submit',
        async (event) => {

          event.preventDefault();


          try {

            await post(
              '/skills/want',
              {

                name:
                  document.getElementById(
                    'wanted-skill-name'
                  ).value,

                desired_level:
                  document.getElementById(
                    'wanted-level'
                  ).value,

                description:
                  document.getElementById(
                    'wanted-description'
                  )?.value || ''

              }
            );


            fill(
              await get('/users/me')
            );


            event.target.reset();


          } catch (error) {

            showError(
              'wanted-error',
              error.message
            );

          }

        }
      );


    // =================================================
    // AVAILABILITY
    // =================================================

    document
      .getElementById('availability-form')
      ?.addEventListener(
        'submit',
        async (event) => {

          event.preventDefault();


          try {

            const dayType =
              document.getElementById(
                'avail-day-type'
              )?.value;


            const timeSlot =
              document.getElementById(
                'avail-time-slot'
              )?.value;

            const timeRange = {
              Morning: ['08:00', '12:00'],
              Afternoon: ['12:00', '17:00'],
              Evening: ['17:00', '22:00']
            }[timeSlot] || [null, null];


            await post(
              '/skills/availability',
              {

                day_type:
                  dayType,

                start_time:
                  timeRange[0],

                end_time:
                  timeRange[1]

              }
            );


            fill(
              await get('/users/me')
            );


            event.target.reset();


          } catch (error) {

            showError(
              'avail-error',
              error.message
            );

          }

        }
      );


  } catch (error) {

    showError(
      'profile-error',
      error.message
    );

  }

}


// =====================================================
// ERROR DISPLAY
// =====================================================

function showError(id, message) {

  const element =
    document.getElementById(id);


  if (!element) {
    return;
  }


  element.textContent =
    message || 'Something went wrong.';


  element.style.display =
    'block';

}


// =====================================================
// PROFILE TABS
// =====================================================

function initTabs() {

  const buttons =
    document.querySelectorAll(
      '.tab-btn'
    );


  const panels =
    document.querySelectorAll(
      '.tab-panel'
    );


  buttons.forEach(
    button => {

      button.addEventListener(
        'click',
        () => {

          const target =
            button.dataset.tab;


          // Active button
          buttons.forEach(
            item => {

              item.classList.remove(
                'tab-active'
              );

            }
          );


          button.classList.add(
            'tab-active'
          );


          // Show correct panel
          panels.forEach(
            panel => {

              panel.classList.toggle(
                'tab-hidden',
                panel.dataset.panel !== target
              );

            }
          );

        }
      );

    }
  );

}


// =====================================================
// PROFILE PHOTO SYSTEM
// =====================================================

let cameraStream = null;


function initProfilePhoto() {

  const avatarWrap =
    document.getElementById(
      'profile-avatar-wrap'
    );


  const profileAvatar =
    document.getElementById(
      'profile-avatar'
    );


  const photoModal =
    document.getElementById(
      'photo-action-modal'
    );


  const largePhoto =
    document.getElementById(
      'large-profile-photo'
    );


  const closePhotoButton =
    document.getElementById(
      'close-photo-action'
    );


  const takePhotoButton =
    document.getElementById(
      'take-photo-btn'
    );


  const choosePhotoButton =
    document.getElementById(
      'choose-photo-btn'
    );


  const removePhotoButton =
    document.getElementById(
      'remove-photo-btn'
    );


  const photoInput =
    document.getElementById(
      'profile-photo-input'
    );


  // Camera
  const cameraModal =
    document.getElementById(
      'camera-modal'
    );


  const video =
    document.getElementById(
      'camera-video'
    );


  const canvas =
    document.getElementById(
      'camera-canvas'
    );


  const captureButton =
    document.getElementById(
      'capture-photo-btn'
    );


  const closeCameraButton =
    document.getElementById(
      'close-camera-btn'
    );


  if (
    !avatarWrap ||
    !photoModal
  ) {

    console.warn(
      'Profile photo elements not found.'
    );

    return;

  }


  // =================================================
  // CLICK PROFILE PHOTO
  // =================================================

  avatarWrap.addEventListener(
    'click',
    () => {

      // Copy current photo to large view
      if (
        profileAvatar &&
        largePhoto
      ) {

        largePhoto.src =
          profileAvatar.src || '';

      }


      // Open full-screen photo screen
      document.body.classList.add(
        'photo-view-open'
      );

      photoModal.classList.add(
        'show'
      );

    }
  );


  // =================================================
  // CLOSE PHOTO SCREEN
  // =================================================

  closePhotoButton?.addEventListener(
    'click',
    () => {

      photoModal.classList.remove(
        'show'
      );

      document.body.classList.remove(
        'photo-view-open'
      );

    }
  );


  // =================================================
  // CLICK OUTSIDE PHOTO CONTENT
  // =================================================

  photoModal.addEventListener(
    'click',
    (event) => {

      if (
        event.target === photoModal
      ) {

        photoModal.classList.remove(
          'show'
        );

        document.body.classList.remove(
          'photo-view-open'
        );

      }

    }
  );


  // =================================================
  // TAKE PHOTO
  // =================================================

  takePhotoButton?.addEventListener(
    'click',
    async () => {

      // Hide photo options
      photoModal.classList.remove(
        'show'
      );

      document.body.classList.remove(
        'photo-view-open'
      );


      // Move camera outside profile/container
      // This makes sure camera can cover the whole screen.
      if (
        cameraModal &&
        cameraModal.parentElement !== document.body
      ) {

        document.body.appendChild(
          cameraModal
        );

      }


      // Camera mode ON
      document.body.classList.add(
        'camera-open'
      );


      // Open camera fullscreen
      cameraModal?.classList.add(
        'show'
      );


      try {

        if (
          !navigator.mediaDevices ||
          !navigator.mediaDevices.getUserMedia
        ) {

          throw new Error(
            'Camera API is not available in this browser.'
          );

        }


        cameraStream =
          await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: 'user'
            },
            audio: false
          });


        if (video) {

          video.srcObject =
            cameraStream;


          // Start video
          if (video.play) {

            await video
              .play()
              .catch(() => {});

          }

        }


      } catch (error) {

        console.error(
          'Camera error:',
          error
        );


        closeCamera();


        alert(
          'Camera access nahi mila. Browser mein Camera permission Allow karo.'
        );

      }

    }
  );


  // =================================================
  // CHOOSE FROM DEVICE
  // =================================================

  choosePhotoButton?.addEventListener(
    'click',
    () => {

      photoModal.classList.remove(
        'show'
      );


      photoInput?.click();

    }
  );


  // =================================================
  // DEVICE PHOTO SELECTED
  // =================================================

  photoInput?.addEventListener(
    'change',
    async () => {

      const file =
        photoInput.files?.[0];


      if (!file) {
        return;
      }


      await uploadProfilePhoto(
        file
      );


      // Reset file input
      photoInput.value = '';

    }
  );


  // =================================================
  // REMOVE PHOTO
  // =================================================

  removePhotoButton?.addEventListener(
    'click',
    async () => {

      const confirmed =
        confirm(
          'Remove your profile photo?'
        );


      if (!confirmed) {
        return;
      }


      try {
        const token = localStorage.getItem('accessToken') || localStorage.getItem('token');

        const response =
          await fetch(
            '/api/users/me/profile-picture',
            {
              method: 'DELETE',

              headers: {
                Authorization:
                  `Bearer ${token}`
              }

            }
          );


        const data =
          await response.json();


        if (!response.ok) {

          throw new Error(
            data.message ||
            'Unable to remove photo.'
          );

        }


        // Clear images
        if (profileAvatar) {
          profileAvatar.src = '/uploads/profile/default-avatar.svg';
        }


        if (largePhoto) {
          largePhoto.src = '/uploads/profile/default-avatar.svg';
        }


        // Close photo screen
        photoModal.classList.remove(
          'show'
        );

        document.body.classList.remove(
          'photo-view-open'
        );


        alert(
          'Profile photo removed.'
        );


      } catch (error) {

        console.error(
          error
        );


        alert(
          error.message
        );

      }

    }
  );


  // =================================================
  // CAPTURE CAMERA PHOTO
  // =================================================

  captureButton?.addEventListener(
    'click',
    () => {

      if (!video || !canvas) {

        alert(
          'Camera is not available.'
        );

        return;

      }


      const width =
        video.videoWidth;


      const height =
        video.videoHeight;


      if (
        !width ||
        !height
      ) {

        alert(
          'Camera is not ready. Please wait.'
        );

        return;

      }


      canvas.width =
        width;


      canvas.height =
        height;


      const context =
        canvas.getContext(
          '2d'
        );


      if (!context) {

        alert(
          'Unable to capture photo.'
        );

        return;

      }


      context.drawImage(
        video,
        0,
        0,
        width,
        height
      );


      canvas.toBlob(
        async (blob) => {

          if (!blob) {

            alert(
              'Photo capture failed.'
            );

            return;

          }


          const file =
            new File(
              [blob],
              `profile-${Date.now()}.jpg`,
              {
                type: 'image/jpeg'
              }
            );


          await uploadProfilePhoto(
            file
          );


          closeCamera();

        },
        'image/jpeg',
        0.9
      );

    }
  );


  // =================================================
  // CLOSE CAMERA
  // =================================================

  closeCameraButton?.addEventListener(
    'click',
    closeCamera
  );


  function closeCamera() {

    // Stop camera completely
    if (cameraStream) {

      cameraStream
        .getTracks()
        .forEach(
          track => track.stop()
        );

      cameraStream = null;

    }


    // Remove video stream
    if (video) {

      video.srcObject =
        null;

    }


    // Hide camera
    cameraModal?.classList.remove(
      'show'
    );


    // Return to the photo options so the user can choose the next action.
    photoModal?.classList.add(
      'show'
    );

    document.body.classList.add(
      'photo-view-open'
    );


    // Restore profile page
    document.body.classList.remove(
      'camera-open'
    );

  }


  // =================================================
  // ESCAPE KEY
  // =================================================

  document.addEventListener(
    'keydown',
    (event) => {

      if (
        event.key !== 'Escape'
      ) {

        return;

      }


      // If camera is open
      if (
        cameraModal?.classList.contains(
          'show'
        )
      ) {

        closeCamera();

        return;

      }


      // If photo options are open
      if (
        photoModal?.classList.contains(
          'show'
        )
      ) {

        photoModal.classList.remove(
          'show'
        );

      }

    }
  );

}


// =====================================================
// UPLOAD PROFILE PHOTO
// =====================================================

async function uploadProfilePhoto(file) {

  // File type
  if (
    !file.type.startsWith(
      'image/'
    )
  ) {

    alert(
      'Please select an image.'
    );

    return;

  }


  // Maximum 5 MB
  if (
    file.size >
    5 * 1024 * 1024
  ) {

    alert(
      'Maximum photo size is 5 MB.'
    );

    return;

  }


  const formData =
    new FormData();


  formData.append(
    'profile_picture',
    file
  );


  try {
    const token = localStorage.getItem('accessToken') || localStorage.getItem('token');

    const response =
      await fetch(
        '/api/users/me/profile-picture',
        {
          method: 'POST',

          headers: {
            Authorization:
              `Bearer ${token}`
          },

          body: formData

        }
      );


    const data =
      await response.json();


    if (!response.ok) {

      throw new Error(
        data.message ||
        'Photo upload failed.'
      );

    }


    // Update profile avatar
    const avatar =
      document.getElementById(
        'profile-avatar'
      );


    if (avatar) {

      avatar.src =
        data.profile_picture +
        '?t=' +
        Date.now();

    }


    // Update large photo
    const largePhoto =
      document.getElementById(
        'large-profile-photo'
      );


    if (largePhoto) {

      largePhoto.src =
        data.profile_picture +
        '?t=' +
        Date.now();

    }


    alert(
      'Profile photo updated successfully.'
    );


  } catch (error) {

    console.error(
      'Photo upload error:',
      error
    );


    alert(
      error.message
    );

  }

}


// =====================================================
// START EVERYTHING
// =====================================================

document.addEventListener(
  'DOMContentLoaded',
  () => {

    init();

    initTabs();

    initProfilePhoto();

  }
);
