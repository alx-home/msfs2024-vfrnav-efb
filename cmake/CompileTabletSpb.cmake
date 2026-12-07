# Compiles the EFB tablet panel definition with the MSFS SDK packager.
#
# fspackagetool.exe needs an installed simulator: it reads the MSFS install path
# from the registry. CI runners have no simulator, so when the packager cannot
# run we fall back to the committed artifact. To keep that safe, the fallback is
# only accepted when the panel XML still matches the hash recorded next to it;
# otherwise the build fails and asks for the panel to be regenerated locally.
#
# Required -D variables:
#   SOURCE_XML        panel definition to compile
#   OUTPUT_SPB        compiled artifact the build consumes
#   SDK_PROJECT_DIR   staging project used by fspackagetool
#   SDK_SPB           artifact produced inside SDK_PROJECT_DIR
#   PACKAGER          path to fspackagetool.exe
#   FALLBACK_SPB      committed artifact used when the packager cannot run
#   FALLBACK_HASH     file holding the normalized SHA256 of SOURCE_XML

if(NOT EXISTS "${SOURCE_XML}")
    message(FATAL_ERROR "Missing panel definition: ${SOURCE_XML}")
endif()

get_filename_component(OUTPUT_DIR "${OUTPUT_SPB}" DIRECTORY)
file(MAKE_DIRECTORY "${SDK_PROJECT_DIR}/input" "${OUTPUT_DIR}")
file(COPY "${SOURCE_XML}" DESTINATION "${SDK_PROJECT_DIR}/input")
file(REMOVE "${SDK_SPB}" "${OUTPUT_SPB}")

set(COMPILE_ERROR "")
if(EXISTS "${PACKAGER}")
    execute_process(
        COMMAND "${PACKAGER}"
            "${SDK_PROJECT_DIR}/sdk-project.xml"
            -outputdir "${SDK_PROJECT_DIR}/output"
            -tempdir "${SDK_PROJECT_DIR}/temp"
            -rebuild -nopause
        WORKING_DIRECTORY "${SDK_PROJECT_DIR}"
        RESULT_VARIABLE PACKAGER_RESULT
        OUTPUT_VARIABLE PACKAGER_OUTPUT
        ERROR_VARIABLE PACKAGER_ERROR
    )
    if(NOT PACKAGER_RESULT EQUAL 0)
        string(STRIP "${PACKAGER_OUTPUT}${PACKAGER_ERROR}" COMPILE_ERROR)
    elseif(NOT EXISTS "${SDK_SPB}")
        set(COMPILE_ERROR "fspackagetool.exe did not produce ${SDK_SPB}")
    endif()
else()
    set(COMPILE_ERROR "fspackagetool.exe not found at ${PACKAGER}")
endif()

if(COMPILE_ERROR STREQUAL "" AND EXISTS "${SDK_SPB}")
    configure_file("${SDK_SPB}" "${OUTPUT_SPB}" COPYONLY)
    return()
endif()

# The packager could not run: accept the committed artifact only for the exact
# XML it was produced from, so a panel change can never ship stale bytes.
if(NOT EXISTS "${FALLBACK_SPB}" OR NOT EXISTS "${FALLBACK_HASH}")
    message(FATAL_ERROR
        "Could not compile ${SOURCE_XML} and no committed artifact is available.\n"
        "${COMPILE_ERROR}\n"
        "Run a build on a machine with Microsoft Flight Simulator 2024 installed."
    )
endif()

file(READ "${SOURCE_XML}" SOURCE_HEX HEX)
string(TOLOWER "${SOURCE_HEX}" SOURCE_HEX)
# Normalize CRLF to LF at the byte level; hashing the hex avoids CMake's text-mode
# line-ending translation, so the signature is identical on any checkout.
string(REGEX REPLACE "0d0a" "0a" SOURCE_HEX "${SOURCE_HEX}")
file(WRITE "${OUTPUT_DIR}/cockpit_tablet.normalized.hex" "${SOURCE_HEX}")
file(SHA256 "${OUTPUT_DIR}/cockpit_tablet.normalized.hex" SOURCE_HASH)
file(READ "${FALLBACK_HASH}" RECORDED_HASH)
string(STRIP "${RECORDED_HASH}" RECORDED_HASH)

if(NOT SOURCE_HASH STREQUAL RECORDED_HASH)
    message(FATAL_ERROR
        "Could not compile ${SOURCE_XML} and the committed artifact is outdated.\n"
        "${COMPILE_ERROR}\n"
        "Regenerate it on a machine with Microsoft Flight Simulator 2024 installed, then "
        "update ${FALLBACK_SPB} and ${FALLBACK_HASH} (expected ${SOURCE_HASH})."
    )
endif()

configure_file("${FALLBACK_SPB}" "${OUTPUT_SPB}" COPYONLY)
message(WARNING
    "Compiled the EFB tablet panel from the committed artifact: the MSFS packager could not "
    "run (${COMPILE_ERROR}). Result is valid for the current panel definition."
)
