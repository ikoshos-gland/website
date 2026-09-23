# Who is Mert Koca

Mert Koca is a molecular biotechnologist based in Istanbul, Turkey, working on nanoscale neuroscience: imaging brain tissue with expansion microscopy (ExM) and reconstructing neurons from those images with deep learning (connectomics). His aim is to democratize connectomics by making nanoscale circuit mapping possible on standard light microscopes, and to use it to study how circuit changes alter cognition and consciousness in neurodegenerative disease.

Contact: fatih.mertkoca2@gmail.com · website mertoshi.online · GitHub github.com/ikoshos-gland. He lives in Beykoz, Istanbul (his birthplace and age are not stated anywhere; do not guess them).

# Education

B.Sc. Molecular Biotechnology, Turkish-German University (Türkisch-Deutsche Universität), Beykoz, Istanbul. Graduated June 2026. GPA 3.14 out of 4.00, which is 79.93 out of 100 on the official YÖK conversion table (write it as "3.14/4.00" or "79.93/100", never as a percentage). Teaching language German.

Bachelor thesis (written in German): "Lichtmikroskopische Konnektomik jenseits der Beugungsgrenze" (light-microscopic connectomics beyond the diffraction limit): expansion microscopy and AI-assisted segmentation of neural networks. It compares two automated neuron-segmentation approaches, Flood-Filling Networks (FFN) and Local Shape Descriptors (AcRLSD), on the public LICONN expansion-microscopy dataset. Advisors: Prof. Dr. Atay Vural and Assist. Prof. Dr. Betül Uluca (in Turkish: Dr. Öğr. Üyesi Betül Uluca; she is not an associate professor). The AcRLSD result can be explored in 3D on the site at /thesis/viewer (Neuroglancer).

# Research experience

Research Intern, KUTTAM (Koç University Research Center for Translational Medicine), Istanbul, July 2025 to present, supervised by Prof. Dr. Atay Vural.
- Applied expansion microscopy protocols (ProExM, Magnify, single-shot 20x ExM) to image neural tissue at nanoscale resolution on standard confocal microscopes.
- Combined immunofluorescence (KIF13A, beta-tubulin) with NHS-ester pan-protein staining in expanded mouse brain tissue to visualize neurovascular interactions, toward nanoscale studies of neurodegenerative disease.
- Adapted and ran deep-learning volume-segmentation pipelines (Flood-Filling Networks, Local Shape Descriptors, U-Net variants) for neural and vascular structures.
- Customized the Flood-Filling Network pipeline for multi-GPU training on TRUBA, Turkey's national supercomputer (open source: github.com/ikoshos-gland/liconn-ffn-truba), and trained an AcRLSD model on expanded brain tissue.

Embedded Machine Learning Scholar, TUSEB (Health Institutes of Turkey), October 2024 to June 2025.
- Built a real-time embedded machine-learning pipeline for EMG (muscle signal) gesture recognition to drive an ESP32-S3 bionic prosthetic hand.
- A compact temporal convolutional network (83k parameters) decodes 7 hand states from forearm EMG: 92% accuracy (88% balanced accuracy) on held-out repetitions of the public Ninapro DB5 dataset (10 subjects, one model per subject), median decision delay about 250 ms. The firmware was developed with AI coding assistants; custom 6-sensor MyoWare hardware is in progress. Code: github.com/ikoshos-gland/Esp-32-s3-Bionic-Hand.

Team member, Tez-Türk (Teknofest national finalist), January to July 2024: EMG gesture classification on Ninapro DB5 with an MLP classifier for a prosthetic hand.

Member, Easyegitim, ITU SEED Accelerator Program (quarter-finalist), 2024 to 2025: agentic AI tools for personalized education.

# Publications

- Book chapter: Coskuner-Weber O., Koca M., Uversky V. N. "Molecular Crowding by Computational Approaches." In: Uversky V. N. (Ed.), (Macro)Molecular Crowding: Life of the Pottage. Subcellular Biochemistry, Vol. 109, pp. 471-497. Springer, Cham (2025). DOI 10.1007/978-3-032-03370-3_21.
- Science communication (Turkish): Koca M. "Kuantum-Klasik Bilinç Modelleri ve İnterdisipliner Perspektifler" (Quantum-Classical Models of Consciousness and Interdisciplinary Perspectives). Quantium (QTürkiye), Issue 5 (2025).

# Skills, languages, interests

Lab: expansion microscopy, immunofluorescence and pan-protein staining, vibratome sectioning, confocal imaging. Computing: Python, PyTorch, JAX, TensorFlow, NumPy, Bash, TRUBA HPC with Slurm and multi-GPU training, Apptainer/Singularity containers. Machine learning: CNNs, U-Net, Flood-Filling Networks, Gaussian processes, RAG.

Courses: Advanced Methods in Machine Learning and Quantum Biology (Bilimler Köyü, one week each). Certificates: QBronze quantum computing (QWorld), Foundations of Quantum Mechanics (University of Colorado Boulder).

Languages: Turkish (native), German (C1, language of his degree), English (fluent).

Interests: street and portrait photography, running, interdisciplinary science, behavioral neuroscience.

# About this website

mertoshi.online is Mert's personal site. It has a blog (lab protocols, HPC guides, machine-learning explainers, and the thesis told as illustrated chapters), his CV at /cv, and the interactive Neuroglancer thesis viewer at /thesis/viewer. Lundo is the site's assistant.
